import { StrictMode } from "react"
import { act, render, screen, waitFor } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import { afterEach, expect, test, vi } from "vitest"
import { AuthProvider, useAuth } from "@/features/auth"
import { deferred, observeSession } from "../helpers/auth"
import { makeClinicAccess, makeSession } from "../helpers/fixtures"
import { TEST_SUPABASE_URL } from "../mocks/handlers"
import { server } from "../mocks/server"

function Probe() {
  const { state, can } = useAuth()
  return <output>{state.status}:{can("team.manage") ? "admin" : "denied"}</output>
}

afterEach(() => vi.restoreAllMocks())

test("a recovery event invalidates access already in flight and survives token updates", async () => {
  const { subscriptions } = observeSession()
  const session = makeSession("admin")
  const started = deferred()
  const release = deferred()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, async () => {
    started.resolve()
    await release.promise
    return HttpResponse.json([makeClinicAccess({ role: "admin" })])
  }))
  render(<AuthProvider><Probe /></AuthProvider>)

  act(() => subscriptions[0].emit("INITIAL_SESSION", session))
  await started.promise
  act(() => subscriptions[0].emit("PASSWORD_RECOVERY", session))
  expect(screen.getByText("recovery:denied")).toBeInTheDocument()

  await act(async () => {
    subscriptions[0].emit("TOKEN_REFRESHED", session)
    release.resolve()
  })
  await waitFor(() => expect(screen.queryByText("ready:admin")).toBeNull())
  expect(screen.getByText("recovery:denied")).toBeInTheDocument()
})

test("switching users immediately withdraws the previous account's capabilities", async () => {
  const { subscriptions } = observeSession()
  const session = makeSession("admin")
  const release = deferred()
  let requests = 0
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, async () => {
    if (++requests === 1) return HttpResponse.json([makeClinicAccess({ role: "admin" })])
    await release.promise
    return HttpResponse.json([makeClinicAccess({ role: "staff" })])
  }))
  render(<AuthProvider><Probe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", session))
  expect(await screen.findByText("ready:admin")).toBeInTheDocument()

  const other = { ...session, user: { ...session.user, id: "different-user" } }
  act(() => subscriptions[0].emit("SIGNED_IN", other))
  expect(screen.queryByText("ready:admin")).toBeNull()
  release.resolve()
  expect(await screen.findByText("ready:denied")).toBeInTheDocument()
})

test("StrictMode unsubscribes each mount and ignores events from the disposed subscription", async () => {
  const { subscriptions } = observeSession()
  const session = makeSession("admin")
  const { unmount } = render(<StrictMode><AuthProvider><Probe /></AuthProvider></StrictMode>)
  expect(subscriptions).toHaveLength(2)
  expect(subscriptions[0].unsubscribe).toHaveBeenCalledTimes(1)
  act(() => {
    subscriptions[1].emit("INITIAL_SESSION", null)
    subscriptions[0].emit("PASSWORD_RECOVERY", session)
  })
  expect(screen.getByText("signed_out:denied")).toBeInTheDocument()
  unmount()
  expect(subscriptions[1].unsubscribe).toHaveBeenCalledTimes(1)
})

test.each([
  ["pending", null, "pending"],
  ["rejected", null, "rejected"],
  ["deactivated", "deactivated", null],
] as const)("%s memberships grant no capabilities", async (_, member_status, access_request_status) => {
  const { subscriptions } = observeSession()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
    HttpResponse.json([makeClinicAccess({ member_status, access_request_status, role: "admin" })]),
  ))
  render(<AuthProvider><Probe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("admin")))
  expect(await screen.findByText("blocked:denied")).toBeInTheDocument()
})

test("a stale initial access response cannot restore authorization after a newer session event", async () => {
  const { subscriptions } = observeSession()
  const admin = { ...makeSession("admin"), access_token: "admin-session" }
  const staff = { ...makeSession("staff"), access_token: "staff-session" }
  const started = deferred()
  const release = deferred()
  const finished = deferred()
  let loginToken: string | null = null
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, async ({ request }) => {
      if (request.headers.get("Authorization") === "Bearer admin-session") {
        started.resolve()
        await release.promise
        return HttpResponse.json([makeClinicAccess({ role: "admin" })])
      }
      expect(request.headers.get("Authorization")).toBe("Bearer staff-session")
      return HttpResponse.json([makeClinicAccess({ role: "staff" })])
    }),
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/record_login_activity`, ({ request }) => {
      loginToken = request.headers.get("Authorization")
      return HttpResponse.json(null)
    }),
  )
  function onResponse({ request }: { request: Request }) {
    if (request.headers.get("Authorization") === "Bearer admin-session") finished.resolve()
  }
  server.events.on("response:mocked", onResponse)
  try {
    render(<AuthProvider><Probe /></AuthProvider>)
    act(() => subscriptions[0].emit("INITIAL_SESSION", admin))
    await started.promise

    act(() => subscriptions[0].emit("SIGNED_IN", staff))
    expect(await screen.findByText("ready:denied")).toBeInTheDocument()
    await waitFor(() => expect(loginToken).toBe("Bearer staff-session"))
    act(() => subscriptions[0].emit("SIGNED_OUT", null))

    await act(async () => {
      release.resolve()
      await finished.promise
    })
    expect(screen.getByText("signed_out:denied")).toBeInTheDocument()
    expect(loginToken).toBe("Bearer staff-session")
  } finally {
    server.events.removeListener("response:mocked", onResponse)
  }
})

test("focus rechecks the confirmed identity and revokes access when membership changes", async () => {
  const { subscriptions } = observeSession()
  let active = true
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
    HttpResponse.json([makeClinicAccess({ role: "admin", member_status: active ? "active" : "deactivated" })]),
  ))
  render(<AuthProvider><Probe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("admin")))
  expect(await screen.findByText("ready:admin")).toBeInTheDocument()
  active = false
  act(() => window.dispatchEvent(new Event("focus")))
  expect(await screen.findByText("blocked:denied")).toBeInTheDocument()
})
