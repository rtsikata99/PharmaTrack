import { daysRemaining, todayDayNumber } from "../utils/expiry";

// Default alert thresholds: 90, 60, 30 days before expiry and on expiry.
export const DEFAULT_ALERT_THRESHOLDS = [90, 60, 30, 0];

export function normalizeThresholds(settings) {
  const values = (settings || [])
    .filter((setting) => setting && setting.is_active !== false)
    .map((setting) => Number(setting.threshold_days))
    .filter((days) => Number.isFinite(days) && days >= 0);

  const unique = [...new Set(values)].sort((a, b) => b - a);
  return unique.length > 0 ? unique : DEFAULT_ALERT_THRESHOLDS;
}

export function alertLevelForThreshold(thresholdDays) {
  if (thresholdDays <= 0) return "expired";
  if (thresholdDays <= 30) return "critical";
  if (thresholdDays <= 60) return "warning";
  return "upcoming";
}

// Build one alert row for each threshold a batch has crossed.
// Each (batch_id, threshold_days) pair is unique, so the database stores it once.
export function computeAlertRows(
  batches,
  thresholds,
  todayNumber = todayDayNumber()
) {
  const rows = [];
  const activeThresholds = normalizeThresholds(
    (thresholds || DEFAULT_ALERT_THRESHOLDS).map((threshold_days) => ({
      threshold_days,
      is_active: true,
    }))
  );

  for (const batch of batches || []) {
    const quantity = Number(batch.quantity_on_hand || 0);
    if (quantity <= 0) continue;

    const days = daysRemaining(batch.expiry_date, todayNumber);
    if (days === null) continue;

    for (const thresholdDays of activeThresholds) {
      if (days <= thresholdDays) {
        rows.push({
          batch_id: batch.id,
          threshold_days: thresholdDays,
          alert_level: alertLevelForThreshold(thresholdDays),
          expiry_date: batch.expiry_date,
          quantity,
        });
      }
    }
  }

  return rows;
}

// In-app alert persistence (the "in-app" channel).
// The same alert rows can later be passed to email or mobile push adapters;
// those channels are not implemented yet.
export async function syncInAppExpiryAlerts(
  supabase,
  batches,
  thresholds,
  todayNumber = todayDayNumber()
) {
  const rows = computeAlertRows(batches, thresholds, todayNumber);
  if (rows.length === 0) return { synced: 0, error: null };

  const { error } = await supabase.from("expiry_alerts").upsert(rows, {
    onConflict: "batch_id,threshold_days",
    ignoreDuplicates: true,
  });

  return { synced: rows.length, error };
}
