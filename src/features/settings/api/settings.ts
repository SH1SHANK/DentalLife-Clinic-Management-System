import { invokeFunction } from "../../../infrastructure/supabase/functions.ts"

export type GoogleCalendarConnection = {
  connected: boolean
}

/**
 * Fixed clinic connection (Phase 12.2): the Google credential lives in
 * backend secrets, so there is nothing to connect/disconnect from the
 * browser — status is read-only.
 */
export async function getGoogleCalendarStatus(): Promise<GoogleCalendarConnection> {
  const data = await invokeFunction<{ connected: boolean } | null>(
    "google-calendar",
    { body: { action: "status" } },
  )
  return { connected: data?.connected === true }
}
