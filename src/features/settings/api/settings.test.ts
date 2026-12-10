import { HttpResponse, http } from "msw"
import { expect, test } from "vitest"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers"
import { server } from "../../../../tests/mocks/server"
import { disconnectGoogleCalendar, getGoogleCalendarStatus, startGoogleCalendarConnect } from "./settings.ts"

test("Google Calendar API preserves connection status and POST contracts", async () => {
  const authorization_url = "https://accounts.google.com/o/oauth2/v2/auth?state=synthetic"
  const status = { connected: false, status: "not_connected", account_email: null, last_synced_at: null, error: null }
  let disconnected = false
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_google_calendar_status`, () => HttpResponse.json(status)),
    http.post(`${TEST_SUPABASE_URL}/functions/v1/google-calendar-connect`, async ({ request }) => {
      expect(await request.json()).toEqual({})
      return HttpResponse.json({ authorization_url })
    }),
    http.post(`${TEST_SUPABASE_URL}/functions/v1/google-calendar-disconnect`, async ({ request }) => {
      expect(await request.json()).toEqual({})
      disconnected = true
      return HttpResponse.json({ disconnected: true })
    }),
  )
  expect(await getGoogleCalendarStatus()).toEqual(status)
  expect(await startGoogleCalendarConnect()).toBe(authorization_url)
  await disconnectGoogleCalendar()
  expect(disconnected).toBe(true)
})

test("Google Calendar connect denies invalid redirect destinations", async () => {
  server.use(http.post(`${TEST_SUPABASE_URL}/functions/v1/google-calendar-connect`, () =>
    HttpResponse.json({ authorization_url: "https://other.example.com/o/oauth2/v2/auth" }),
  ))
  await expect(startGoogleCalendarConnect()).rejects.toThrow("Could not start Google Calendar authorization.")
})
