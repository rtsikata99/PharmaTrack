import { supabase } from "./supabase";

export async function manageStaffAccount(action, payload = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Your session is missing. Please sign in again.");
  }

  const { data, error } = await supabase.functions.invoke("manage-staff", {
    body: { action, ...payload },
    headers: {
      Authorization: `Bearer ${session.access_token}`,
    },
  });

  if (error) {
    let message = error.message || "The staff account request failed.";
    try {
      if (error.context && typeof error.context.json === "function") {
        const body = await error.context.json();
        if (body?.error) {
          message = body.error;
        }
      }
    } catch {
      // Keep the original error message when the response body cannot be read.
    }
    throw new Error(message);
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data || {};
}
