import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function daysRemaining(expiryDate: string): number | null {
  if (!expiryDate) return null;
  const expiry = new Date(expiryDate + "T00:00:00Z").getTime();
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((expiry - today) / (1000 * 60 * 60 * 24));
}

function thresholdLabel(days: number): string {
  if (days < 0) return "Expired";
  if (days <= 7) return "Critical";
  if (days <= 30) return "Approaching expiry";
  if (days <= 60) return "Warning";
  return "Early warning";
}

function applicableThresholds(days: number): number[] {
  if (days < 0) return [0];
  const result: number[] = [];
  if (days <= 90) result.push(90);
  if (days <= 60) result.push(60);
  if (days <= 30) result.push(30);
  if (days <= 7) result.push(7);
  return result;
}

function prefKeyForThreshold(threshold: number): string {
  if (threshold <= 0) return "alert_expired";
  if (threshold <= 7) return "alert_7";
  if (threshold <= 30) return "alert_30";
  if (threshold <= 60) return "alert_60";
  return "alert_90";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:admin@pharmatrack.local";

  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    return json(500, { error: "Server configuration is incomplete." });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Load batches with product details.
  const { data: batches, error: batchError } = await adminClient
    .from("product_batches")
    .select("id, product_id, batch_number, expiry_date, quantity_on_hand, products(generic_name, strength, brand_name)");

  if (batchError) {
    return json(500, { error: batchError.message });
  }

  // Load active profiles.
  const { data: profiles, error: profileError } = await adminClient
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("is_active", true);

  if (profileError) {
    return json(500, { error: profileError.message });
  }

  const profileIds = (profiles || []).map((p: { id: string }) => p.id);

  // Load preferences.
  const { data: prefsData } = await adminClient
    .from("notification_preferences")
    .select("*")
    .in("user_id", profileIds);

  const prefsByUser = new Map<string, Record<string, unknown>>();
  for (const p of prefsData || []) {
    prefsByUser.set(p.user_id, p);
  }

  // Load subscriptions.
  const { data: subscriptions } = await adminClient
    .from("push_subscriptions")
    .select("*")
    .in("user_id", profileIds);

  const subsByUser = new Map<string, Array<Record<string, unknown>>>();
  for (const s of subscriptions || []) {
    const list = subsByUser.get(s.user_id) || [];
    list.push(s);
    subsByUser.set(s.user_id, list);
  }

  // Load existing delivery log.
  const { data: existingLog } = await adminClient
    .from("push_notification_log")
    .select("user_id, batch_id, threshold_days");

  const delivered = new Set<string>();
  for (const row of existingLog || []) {
    delivered.add(`${row.user_id}:${row.batch_id}:${row.threshold_days}`);
  }

  let sentCount = 0;
  let skippedCount = 0;

  for (const profile of profiles || []) {
    const userId = profile.id;
    const prefs = prefsByUser.get(userId) || {
      push_enabled: false,
      expiry_enabled: true,
      alert_90: true,
      alert_60: true,
      alert_30: true,
      alert_7: true,
      alert_expired: true,
    };

    if (!prefs.expiry_enabled) continue;

    const userSubs = subsByUser.get(userId) || [];
    if (userSubs.length === 0) continue;
    if (!prefs.push_enabled) continue;

    for (const batch of batches || []) {
      const quantity = Number(batch.quantity_on_hand || 0);
      if (quantity <= 0) continue;

      const days = daysRemaining(batch.expiry_date);
      if (days === null) continue;

      const thresholds = applicableThresholds(days);
      if (thresholds.length === 0) continue;

      const product = (batch as { products?: { generic_name?: string; strength?: string } }).products;
      const medicineName = `${product?.generic_name || "Medicine"} ${product?.strength || ""}`.trim();
      const batchNumber = batch.batch_number || "-";
      const expiryDate = batch.expiry_date;

      for (const threshold of thresholds) {
        const prefKey = prefKeyForThreshold(threshold);
        if (prefs[prefKey] === false) continue;

        const deliveryKey = `${userId}:${batch.id}:${threshold}`;
        if (delivered.has(deliveryKey)) {
          skippedCount += 1;
          continue;
        }

        const status = thresholdLabel(days < 0 ? -1 : threshold);
        const daysText =
          days < 0
            ? `Expired ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`
            : `Expires in ${days} day${days === 1 ? "" : "s"}`;

        const title = "PharmaTrack Expiry Alert";
        const body = [
          `Medicine: ${medicineName}`,
          `Batch: ${batchNumber}`,
          `Quantity Remaining: ${quantity}`,
          `Expiry Date: ${expiryDate}`,
          `Status: ${daysText}.`,
        ].join("\n");

        const payload = JSON.stringify({
          title,
          body,
          tag: `expiry-${batch.id}-${threshold}`,
          data: { url: "/", batchId: batch.id, threshold },
          requireInteraction: threshold <= 7,
        });

        let deliveredAny = false;
        for (const sub of userSubs) {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payload
            );
            deliveredAny = true;
          } catch (err) {
            const statusCode = (err as { statusCode?: number })?.statusCode;
            if (statusCode === 410 || statusCode === 404) {
              // Subscription expired; remove it.
              await adminClient
                .from("push_subscriptions")
                .delete()
                .eq("id", sub.id);
            }
            console.error("Push delivery error:", err);
          }
        }

        if (deliveredAny) {
          // Record in-app notification (avoid duplicates via unique index).
          try {
            await adminClient.from("notifications").insert({
              user_id: userId,
              title,
              body,
              type: "expiry",
              related_id: batch.id,
              threshold_days: threshold,
              read: false,
            });
          } catch {
            // Duplicate or other error; ignore.
          }

          await adminClient.from("push_notification_log").insert({
            user_id: userId,
            batch_id: batch.id,
            threshold_days: threshold,
          });

          delivered.add(deliveryKey);
          sentCount += 1;
        }
      }
    }
  }

  return json(200, { sent: sentCount, skipped: skippedCount });
});