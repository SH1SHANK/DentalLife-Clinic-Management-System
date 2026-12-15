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

/**
 * Flush provider work deferred via setTimeout(0) by event-loop TURNS, not
 * wall-clock milliseconds: each 0ms timer queued after the provider's own
 * runs after it (FIFO), and `act` flushes the resulting microtask chain
 * (MSW round-trip + state publish). Fixed-duration sleeps here flaked
 * under parallel load because a starved event loop could still be behind
 * a 50ms sleep when the assertion ran.
 */
async function flushDeferredWork(rounds = 3) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise<void>((resolveTurn) => setTimeout(resolveTurn, 0))
    })
  }
}

afterEach(() => vi.restoreAllMocks())

test("a recovery event invalidates access already in flight and survives token updates", async () => {
  const { subscriptions } = observeSession()
  const session = makeSession("admin")
  const started = deferred()
  const release = deferred()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, async () => {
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
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, async () => {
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
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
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
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, async ({ request }) => {
      if (request.headers.get("Authorization") === "Bearer admin-session") {
        started.resolve()
        await release.promise
        return HttpResponse.json([makeClinicAccess({ role: "admin" })])
      }
      expect(request.headers.get("Authorization")).toBe("Bearer staff-session")
      return HttpResponse.json([makeClinicAccess({ role: "staff" })])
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
    act(() => subscriptions[0].emit("SIGNED_OUT", null))

    await act(async () => {
      release.resolve()
      await finished.promise
    })
    expect(screen.getByText("signed_out:denied")).toBeInTheDocument()
  } finally {
    server.events.removeListener("response:mocked", onResponse)
  }
})

test("focus rechecks the confirmed identity and revokes access when membership changes", async () => {
  const { subscriptions } = observeSession()
  let active = true
  let accessRequests = 0
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () => {
    accessRequests++
    return HttpResponse.json([makeClinicAccess({ role: "admin", member_status: active ? "active" : "deactivated" })])
  }))
  render(<AuthProvider><Probe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("admin")))
  expect(await screen.findByText("ready:admin")).toBeInTheDocument()
  active = false
  // Routine focus inside the freshness window must not re-resolve.
  act(() => window.dispatchEvent(new Event("focus")))
  await flushDeferredWork()
  expect(screen.getByText("ready:admin")).toBeInTheDocument()
  const requestsBeforeStaleFocus = accessRequests
  // Once the resolution is stale, focus re-verifies and revocation applies.
  const realNow = Date.now
  vi.spyOn(Date, "now").mockImplementation(() => realNow() + 6 * 60_000)
  try {
    act(() => window.dispatchEvent(new Event("focus")))
    expect(await screen.findByText("blocked:denied")).toBeInTheDocument()
    expect(accessRequests).toBeGreaterThan(requestsBeforeStaleFocus)
  } finally {
    vi.spyOn(Date, "now").mockImplementation(realNow)
  }
})

function ReasonProbe() {
  const { state } = useAuth()
  const detail =
    state.status === "blocked"
      ? state.reason
      : state.status === "signed_out"
        ? (state.reason ?? "plain")
        : ""
  return <output>state:{state.status}:{detail}</output>
}

test("backend failure during initial access resolution blocks as unavailable, not unauthorized", async () => {
  const { subscriptions } = observeSession()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
    HttpResponse.json({ message: "502 Bad Gateway" }, { status: 502 }),
  ))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("staff")))
  expect(await screen.findByText("state:blocked:unavailable")).toBeInTheDocument()
})

test("401 during access resolution ends the session as expired", async () => {
  const { subscriptions } = observeSession()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
    HttpResponse.json(
      { code: "PGRST301", message: "JWT expired" },
      { status: 401 },
    ),
  ))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("staff")))
  expect(await screen.findByText("state:signed_out:expired")).toBeInTheDocument()
})

test("TOKEN_REFRESHED rotates credentials without re-resolving membership", async () => {
  const { subscriptions } = observeSession()
  let accessRequests = 0
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () => {
    accessRequests++
    return HttpResponse.json([makeClinicAccess({ role: "admin" })])
  }))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  const session = makeSession("admin")
  act(() => subscriptions[0].emit("INITIAL_SESSION", session))
  expect(await screen.findByText("state:ready:")).toBeInTheDocument()
  const before = accessRequests
  act(() =>
    subscriptions[0].emit("TOKEN_REFRESHED", { ...session, access_token: "rotated-token" }),
  )
  await flushDeferredWork()
  expect(accessRequests).toBe(before)
  expect(screen.getByText("state:ready:")).toBeInTheDocument()
})

test("stale TOKEN_REFRESHED re-resolves membership and applies deactivation", async () => {
  const { subscriptions } = observeSession()
  let active = true
  let accessRequests = 0
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () => {
    accessRequests++
    return HttpResponse.json([makeClinicAccess({ role: "admin", member_status: active ? "active" : "deactivated" })])
  }))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  const session = makeSession("admin")
  act(() => subscriptions[0].emit("INITIAL_SESSION", session))
  expect(await screen.findByText("state:ready:")).toBeInTheDocument()
  const requestsWhenReady = accessRequests

  // Fresh rotation: no re-resolution (Pass II freshness bound).
  act(() => subscriptions[0].emit("TOKEN_REFRESHED", { ...session, access_token: "rotated-fresh" }))
  await flushDeferredWork()
  expect(accessRequests).toBe(requestsWhenReady)
  expect(screen.getByText("state:ready:")).toBeInTheDocument()

  // Stale rotation after deactivation: membership re-resolves and the
  // session is blocked as deactivated.
  active = false
  const realNow = Date.now
  vi.spyOn(Date, "now").mockImplementation(() => realNow() + 61_000)
  try {
    act(() => subscriptions[0].emit("TOKEN_REFRESHED", { ...session, access_token: "rotated-stale" }))
    expect(await screen.findByText("state:blocked:deactivated")).toBeInTheDocument()
  } finally {
    vi.spyOn(Date, "now").mockImplementation(realNow)
  }
  expect(accessRequests).toBeGreaterThan(requestsWhenReady)
})

test("cross-tab storage replacement resolves the incoming identity instead of stranding", async () => {
  const { subscriptions } = observeSession()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, ({ request }) => {
    const isStaffToken = request.headers.get("Authorization")?.includes("staff-session")
    return HttpResponse.json([makeClinicAccess({ role: isStaffToken ? "staff" : "admin" })])
  }))
  render(<AuthProvider><Probe /></AuthProvider>)
  const adminSession = { ...makeSession("admin"), access_token: "admin-session" }
  act(() => subscriptions[0].emit("INITIAL_SESSION", adminSession))
  expect(await screen.findByText("ready:admin")).toBeInTheDocument()

  const staffSession = { ...makeSession("staff"), access_token: "staff-session" }
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", {
      key: "sb-test-auth-token",
      newValue: JSON.stringify(staffSession),
    }))
  })
  expect(await screen.findByText("ready:denied")).toBeInTheDocument()
})

test("transient backend failure on stale-focus recheck keeps the authorized session", async () => {
  const { subscriptions } = observeSession()
  let fail = false
  let failedAttempts = 0
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () => {
    if (!fail) return HttpResponse.json([makeClinicAccess({ role: "admin" })])
    failedAttempts++
    return HttpResponse.json({ message: "503 unavailable" }, { status: 503 })
  }))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("admin")))
  expect(await screen.findByText("state:ready:")).toBeInTheDocument()
  fail = true
  const realNow = Date.now
  vi.spyOn(Date, "now").mockImplementation(() => realNow() + 6 * 60_000)
  try {
    act(() => window.dispatchEvent(new Event("focus")))
    // Synchronize on the recheck actually being issued and settled, not
    // on a fixed sleep: under load the deferred resolution + MSW
    // round-trip can outlast any fixed duration.
    await waitFor(() => expect(failedAttempts).toBeGreaterThan(0))
    await flushDeferredWork()
  } finally {
    vi.spyOn(Date, "now").mockImplementation(realNow)
  }
  expect(screen.getByText("state:ready:")).toBeInTheDocument()
})

test("session ending without user sign-out is reported as expired", async () => {
  const { subscriptions } = observeSession()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
    HttpResponse.json([makeClinicAccess({ role: "staff" })]),
  ))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("staff")))
  expect(await screen.findByText("state:ready:")).toBeInTheDocument()
  act(() => subscriptions[0].emit("SIGNED_OUT", null))
  expect(screen.getByText("state:signed_out:expired")).toBeInTheDocument()
})

test("cross-tab token removal is reported as signed_out_elsewhere, not expired", async () => {
  const { subscriptions } = observeSession()
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
    HttpResponse.json([makeClinicAccess({ role: "staff" })]),
  ))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", makeSession("staff")))
  expect(await screen.findByText("state:ready:")).toBeInTheDocument()
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", {
      key: "sb-test-auth-token",
      newValue: null,
    }))
  })
  expect(screen.getByText("state:signed_out:signed_out_elsewhere")).toBeInTheDocument()
})

test("same-user sign-in after expiry resumes without an initializing flash", async () => {
  const { subscriptions } = observeSession()
  const session = makeSession("staff")
  const started = deferred()
  const release = deferred()
  let requests = 0
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, async () => {
    if (++requests === 1) return HttpResponse.json([makeClinicAccess({ role: "staff" })])
    started.resolve()
    await release.promise
    return HttpResponse.json([makeClinicAccess({ role: "staff" })])
  }))
  render(<AuthProvider><ReasonProbe /></AuthProvider>)
  act(() => subscriptions[0].emit("INITIAL_SESSION", session))
  expect(await screen.findByText("state:ready:")).toBeInTheDocument()
  act(() => subscriptions[0].emit("SIGNED_OUT", null))
  expect(screen.getByText("state:signed_out:expired")).toBeInTheDocument()

  act(() => subscriptions[0].emit("SIGNED_IN", session))
  await started.promise
  // Access re-resolution for the same user is in flight: the state must
  // stay signed_out(expired) so a suspended workspace is not unmounted
  // by an intervening `initializing` render.
  expect(screen.getByText("state:signed_out:expired")).toBeInTheDocument()
  release.resolve()
  expect(await screen.findByText("state:ready:")).toBeInTheDocument()
})
