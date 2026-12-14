import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, test, vi } from "vitest"
import { router } from "@/app/router"
import { App } from "@/app/App"
import { supabase } from "@/infrastructure/supabase/client"
import { restoreSession } from "../helpers/auth"
import { makeClinicAccess, makeSession } from "../helpers/fixtures.ts"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"

describe("App auth, session restoration & role-based routing (MSW)", () => {
  afterEach(async () => {
    vi.restoreAllMocks()
    await router.navigate("/", { replace: true })
  })

  test("restores active staff session and shows access-restricted for /team instead of redirecting", async () => {
    restoreSession(makeSession("staff"))

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
        HttpResponse.json([makeClinicAccess({ role: "staff" })]),
      ),
    )

    await router.navigate("/team", { replace: true })
    render(<App />)

    expect(
      await screen.findByRole("heading", { name: "Access restricted" }),
    ).toBeInTheDocument()
    expect(window.location.pathname).toBe("/team")
  })

  test("allows active admin session to access /team", async () => {
    restoreSession(makeSession("admin"))

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
        HttpResponse.json([makeClinicAccess({ role: "admin" })]),
      ),
      http.get(`${TEST_SUPABASE_URL}/rest/v1/staff`, () =>
        HttpResponse.json([]),
      ),
    )

    await router.navigate("/team", { replace: true })
    render(<App />)

    expect(
      (await screen.findAllByRole("heading", { name: "Team & Access" })).length,
    ).toBeGreaterThan(0)
    expect(window.location.pathname).toBe("/team")
  })

  test("shows AccessStatusScreen for deactivated user and signs out", async () => {
    if (!supabase) throw new Error("Supabase client must be configured in tests")
    const user = userEvent.setup()
    restoreSession(makeSession("staff", "deactivated@dentallife.test"))
    const signOutSpy = vi.spyOn(supabase.auth, "signOut").mockResolvedValue({
      error: null,
    })

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
        HttpResponse.json([
          makeClinicAccess({
            role: "staff",
            member_status: "deactivated",
          }),
        ]),
      ),
    )

    await router.navigate("/today", { replace: true })
    render(<App />)

    expect(
      await screen.findByText("Account deactivated"),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /sign out/i }))
    expect(signOutSpy).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument()
  })

  test("enters update_password mode on PASSWORD_RECOVERY auth event", async () => {
    if (!supabase) throw new Error("Supabase client must be configured in tests")
    const session = makeSession("staff")
    vi.spyOn(supabase.auth, "onAuthStateChange").mockImplementation((cb) => {
      queueMicrotask(() => cb("PASSWORD_RECOVERY", session))
      return {
        data: {
          subscription: {
            id: "sub-1",
            callback: cb,
            unsubscribe: vi.fn(),
          },
        },
      }
    })

    await router.navigate("/reset-password", { replace: true })
    render(<App />)

    expect(
      await screen.findByRole("heading", { name: /set new password/i }),
    ).toBeInTheDocument()
  })
})

test("staff direct navigation to settings lands on their profile without the administration section", async () => {
  restoreSession(makeSession("staff"))
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
      HttpResponse.json([makeClinicAccess({ role: "staff" })]),
    ),
  )
  await router.navigate("/settings", { replace: true })
  render(<App />)
  // /settings redirects to the profile administration tab; staff lack
  // settings.manage, so the profile falls back to the account section and
  // never renders administration controls.
  await waitFor(() => expect(router.state.location.pathname).toBe("/profile"))
  expect((await screen.findAllByText(/Asha Rao/)).length).toBeGreaterThan(0)
  expect(screen.queryByRole("button", { name: "Clinic" })).not.toBeInTheDocument()
})

test("session ending without sign-out explains expiry on the sign-in screen", async () => {
  if (!supabase) throw new Error("Supabase client must be configured in tests")
  const session = makeSession("staff")
  let emit: ((event: string, s: unknown) => void) | undefined
  vi.spyOn(supabase.auth, "onAuthStateChange").mockImplementation((cb) => {
    emit = cb as never
    queueMicrotask(() => cb("INITIAL_SESSION", session))
    return {
      data: { subscription: { id: "sub-exp", callback: cb, unsubscribe: vi.fn() } },
    }
  })
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
      HttpResponse.json([makeClinicAccess({ role: "staff" })]),
    ),
  )
  await router.navigate("/today", { replace: true })
  render(<App />)
  expect(
    await screen.findByRole("heading", { name: /(good (morning|afternoon|evening)|welcome back)/i }, { timeout: 10_000 }),
  ).toBeInTheDocument()
  const { act } = await import("@testing-library/react")
  act(() => emit?.("SIGNED_OUT", null))
  expect(
    await screen.findByText(/your session expired/i),
  ).toBeInTheDocument()
}, 20_000)
