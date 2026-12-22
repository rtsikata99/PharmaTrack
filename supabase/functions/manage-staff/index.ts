import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isValidUsername(value: string) {
  return /^[a-zA-Z0-9._-]{3,30}$/.test(value);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json(405, { error: "Method not allowed." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: "Server configuration is incomplete." });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return json(401, { error: "Missing authorization header." });
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData?.user) {
    return json(401, { error: "Invalid or expired session." });
  }

  const { data: callerProfile, error: callerProfileError } = await callerClient
    .from("profiles")
    .select("role, is_active")
    .eq("id", userData.user.id)
    .single();

  if (callerProfileError || callerProfile?.role !== "manager" || callerProfile?.is_active !== true) {
    return json(403, { error: "Manager access is required." });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid request body." });
  }

  const action = cleanText(body.action);

  try {
    if (action === "create") {
      const fullName = cleanText(body.fullName);
      const username = cleanText(body.username).toLowerCase();
      const contactEmail = cleanText(body.email).toLowerCase();
      const password = cleanText(body.password);

      if (!fullName) {
        return json(400, { error: "Full name is required." });
      }
      if (!isValidUsername(username)) {
        return json(400, { error: "Username must be 3 to 30 characters and use only letters, numbers, dots, underscores, or hyphens." });
      }
      if (contactEmail && !isValidEmail(contactEmail)) {
        return json(400, { error: "Contact email is invalid." });
      }

      const { data: existingUsername } = await adminClient
        .from("profiles")
        .select("id")
        .ilike("username", username)
        .maybeSingle();

      if (existingUsername) {
        return json(409, { error: "An account with this username already exists." });
      }

      const internalEmail = `${username}@staff.pharmatrack.local`;
      const initialPassword = password || `${crypto.randomUUID()}${crypto.randomUUID()}`;

      const { data: createdUser, error: createError } = await adminClient.auth.admin.createUser({
        email: internalEmail,
        password: initialPassword,
        email_confirm: true,
        user_metadata: { full_name: fullName, username },
      });

      if (createError || !createdUser?.user) {
        const message = createError?.message || "Could not create the account.";
        if (/already.*registered|already.*exists|duplicate/i.test(message)) {
          return json(409, { error: "An account with this username already exists." });
        }
        return json(400, { error: message });
      }

      const newUserId = createdUser.user.id;

      const { error: profileError } = await adminClient.from("profiles").upsert({
        id: newUserId,
        full_name: fullName,
        username,
        email: contactEmail || null,
        role: "staff",
        is_active: true,
        avatar_url: null,
      });

      if (profileError) {
        await adminClient.auth.admin.deleteUser(newUserId);
        return json(400, { error: profileError.message || "Could not create the staff profile." });
      }

      return json(200, {
        success: true,
        userId: newUserId,
        username,
        temporaryPassword: password ? null : initialPassword,
        message: password
          ? "Staff account created successfully."
          : "Staff account created. Share the temporary password with the staff member.",
      });
    }

    if (action === "update") {
      const userId = cleanText(body.userId);
      const fullName = cleanText(body.fullName);
      const username = cleanText(body.username).toLowerCase();
      const contactEmail = cleanText(body.email).toLowerCase();

      if (!userId) {
        return json(400, { error: "Staff user ID is required." });
      }
      if (!fullName) {
        return json(400, { error: "Full name is required." });
      }
      if (username && !isValidUsername(username)) {
        return json(400, { error: "Username must be 3 to 30 characters and use only letters, numbers, dots, underscores, or hyphens." });
      }
      if (contactEmail && !isValidEmail(contactEmail)) {
        return json(400, { error: "Contact email is invalid." });
      }

      const { data: targetProfile, error: targetError } = await adminClient
        .from("profiles")
        .select("id, role, username")
        .eq("id", userId)
        .single();

      if (targetError || !targetProfile) {
        return json(404, { error: "Staff account not found." });
      }
      if (targetProfile.role !== "staff") {
        return json(403, { error: "Only staff accounts can be edited here." });
      }

      if (username && username !== targetProfile.username) {
        const { data: duplicateUsername } = await adminClient
          .from("profiles")
          .select("id")
          .ilike("username", username)
          .neq("id", userId)
          .maybeSingle();

        if (duplicateUsername) {
          return json(409, { error: "An account with this username already exists." });
        }

        const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(userId, {
          email: `${username}@staff.pharmatrack.local`,
        });
        if (authUpdateError) {
          return json(400, { error: authUpdateError.message || "Could not update the account username." });
        }
      }

      const updates: Record<string, unknown> = { full_name: fullName };
      if (username) {
        updates.username = username;
      }
      if (contactEmail) {
        updates.email = contactEmail;
      }

      const { error: updateError } = await adminClient
        .from("profiles")
        .update(updates)
        .eq("id", userId);

      if (updateError) {
        return json(400, { error: updateError.message || "Could not update the staff account." });
      }

      return json(200, { success: true, message: "Staff account updated." });
    }

    if (action === "deactivate") {
      const userId = cleanText(body.userId);
      if (!userId) {
        return json(400, { error: "Staff user ID is required." });
      }
      if (userId === userData.user.id) {
        return json(400, { error: "You cannot deactivate your own account." });
      }

      const { data: targetProfile } = await adminClient
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();

      if (!targetProfile || targetProfile.role !== "staff") {
        return json(403, { error: "Only staff accounts can be deactivated." });
      }

      const { error: profileError } = await adminClient
        .from("profiles")
        .update({ is_active: false })
        .eq("id", userId);

      if (profileError) {
        return json(400, { error: profileError.message || "Could not deactivate the account." });
      }

      const { error: banError } = await adminClient.auth.admin.updateUserById(userId, {
        ban_duration: "876000h",
      });

      if (banError) {
        return json(400, { error: banError.message || "Could not deactivate the account." });
      }

      return json(200, { success: true, message: "Staff account deactivated." });
    }

    if (action === "reactivate") {
      const userId = cleanText(body.userId);
      if (!userId) {
        return json(400, { error: "Staff user ID is required." });
      }

      const { data: targetProfile } = await adminClient
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();

      if (!targetProfile || targetProfile.role !== "staff") {
        return json(403, { error: "Only staff accounts can be reactivated." });
      }

      const { error: profileError } = await adminClient
        .from("profiles")
        .update({ is_active: true })
        .eq("id", userId);

      if (profileError) {
        return json(400, { error: profileError.message || "Could not reactivate the account." });
      }

      const { error: unbanError } = await adminClient.auth.admin.updateUserById(userId, {
        ban_duration: "none",
      });

      if (unbanError) {
        return json(400, { error: unbanError.message || "Could not reactivate the account." });
      }

      return json(200, { success: true, message: "Staff account reactivated." });
    }

    if (action === "reset-password") {
      const userId = cleanText(body.userId);
      const newPassword = cleanText(body.newPassword);

      if (!userId) {
        return json(400, { error: "Staff user ID is required." });
      }

      const { data: targetProfile } = await adminClient
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();

      if (!targetProfile || targetProfile.role !== "staff") {
        return json(403, { error: "Only staff accounts can be reset." });
      }

      const temporaryPassword = newPassword || `${crypto.randomUUID()}${crypto.randomUUID()}`;

      const { error: resetError } = await adminClient.auth.admin.updateUserById(userId, {
        password: temporaryPassword,
      });

      if (resetError) {
        return json(400, { error: resetError.message || "Could not reset the password." });
      }

      return json(200, {
        success: true,
        temporaryPassword: newPassword ? null : temporaryPassword,
        message: newPassword
          ? "Password updated successfully."
          : "Password reset successfully. Share the temporary password with the staff member.",
      });
    }

    return json(400, { error: "Unknown action." });
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "Unexpected server error." });
  }
});
