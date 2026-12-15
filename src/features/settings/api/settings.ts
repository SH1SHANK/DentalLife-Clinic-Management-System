import { invokeFunction } from "../../../infrastructure/supabase/functions.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"

export type GoogleCalendarConnection = {
  connected: boolean
  state: "connected" | "needs_reauth" | "degraded" | "not_configured"
}

/**
 * Fixed clinic connection (Phase 12.2): the Google credential lives in
 * backend secrets, so there is nothing to connect/disconnect from the
 * browser — status is read-only.
 */
export async function getGoogleCalendarStatus(): Promise<GoogleCalendarConnection> {
  const data = await invokeFunction<GoogleCalendarConnection | null>(
    "google-calendar",
    { body: { action: "status" } },
  )
  return {
    connected: data?.connected === true,
    state: data?.state ?? "not_configured",
  }
}

export type FileCleanupStatus = {
  lastRunAt: string | null
  lastStatus: string | null
  active: boolean
} | null

/** Latest reserved-upload sweep run (admin RPC; null when unscheduled). */
export async function getFileCleanupStatus(): Promise<FileCleanupStatus> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc("file_cleanup_status")
  if (error || !data || data.length === 0) return null
  const row = data[0] as {
    last_run_at: string | null
    last_status: string | null
    active: boolean
  }
  return {
    lastRunAt: row.last_run_at,
    lastStatus: row.last_status,
    active: row.active,
  }
}
