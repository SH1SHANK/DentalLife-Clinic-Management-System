import { invokeFunction } from "../../../infrastructure/supabase/functions.ts"

export interface GoogleCalendarConnection {
  connected: boolean
  status: "not_connected" | "connected" | "expired"
  account_email: string | null
  last_synced_at: string | null
  error: string | null
}

export type SettingsAdapter = { invokeFunction: typeof invokeFunction }

export const supabaseSettingsAdapter: SettingsAdapter = { invokeFunction }

export async function getGoogleCalendarStatus(
  adapter: SettingsAdapter = supabaseSettingsAdapter
): Promise<GoogleCalendarConnection> {
  return adapter.invokeFunction<GoogleCalendarConnection>("google-calendar-status")
}

export async function startGoogleCalendarConnect(
  adapter: SettingsAdapter = supabaseSettingsAdapter
): Promise<string> {
  const data = await adapter.invokeFunction<{ authorization_url?: string } | null>(
    "google-calendar-connect",
    { body: {} }
  )
  const url = URL.parse(data?.authorization_url ?? "")
  if (url?.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth") {
    throw new Error("Could not start Google Calendar authorization.")
  }
  return url.href
}

export async function disconnectGoogleCalendar(
  adapter: SettingsAdapter = supabaseSettingsAdapter
): Promise<void> {
  await adapter.invokeFunction("google-calendar-disconnect", { body: {} })
}
