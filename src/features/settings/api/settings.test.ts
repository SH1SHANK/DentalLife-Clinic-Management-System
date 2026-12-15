import { HttpResponse, http } from "msw"
import { expect, test } from "vitest"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers"
import { server } from "../../../../tests/mocks/server"
import { getGoogleCalendarStatus } from "./settings.ts"

test("Google Calendar status reads the fixed-connection edge action", async () => {
  server.use(
    http.post(`${TEST_SUPABASE_URL}/functions/v1/google-calendar`, async ({ request }) => {
      expect(await request.json()).toEqual({ action: "status" })
      return HttpResponse.json({ connected: true, state: "connected" })
    }),
  )
  expect(await getGoogleCalendarStatus()).toEqual({ connected: true, state: "connected" })
})

test("Google Calendar status reports not connected when unconfigured", async () => {
  server.use(
    http.post(`${TEST_SUPABASE_URL}/functions/v1/google-calendar`, () =>
      HttpResponse.json({ connected: false, state: "not_configured" }),
    ),
  )
  expect(await getGoogleCalendarStatus()).toEqual({ connected: false, state: "not_configured" })
})
