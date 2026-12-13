import { invokeFunction } from "../../../infrastructure/supabase/functions.ts"

export type GoogleCalendarConnection = {
  connected: boolean
  status: "not_connected" | "connected" | "expired"
  account_email: string | null
  error: string | null
}

export async function getGoogleCalendarStatus(): Promise<GoogleCalendarConnection> {
  const data = await invokeFunction<{ connected: boolean } | null>(
    "google-calendar",
    { body: { action: "status" } },
  )
  const connected = data?.connected === true
  return {
    connected,
    status: connected ? "connected" : "not_connected",
    account_email: null,
    error: null,
  }
}

export async function startGoogleCalendarConnect(): Promise<string> {
  const data = await invokeFunction<{ authorization_url?: string } | null>(
    "google-calendar",
    { body: {action:"connect"} }
  )
  const url = URL.parse(data?.authorization_url ?? "")
  if (url?.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth") {
    throw new Error("Could not start Google Calendar authorization.")
  }
  return url.href
}

export async function disconnectGoogleCalendar(): Promise<void> {
  await invokeFunction("google-calendar", { body: {action:"disconnect"} })
}
