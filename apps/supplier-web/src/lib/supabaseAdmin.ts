import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function ensureNodeWebSocketShim() {
  if (typeof globalThis.WebSocket === "undefined") {
    globalThis.WebSocket = class NoopWebSocket {} as unknown as typeof WebSocket;
  }
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (
    !url ||
    !key ||
    url.includes("your-project-ref") ||
    key.includes("your-supabase-service-role-key")
  ) {
    return null;
  }

  ensureNodeWebSocketShim();

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
