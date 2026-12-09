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

  test("restores active staff session, renders Overview, and redirects /team to /patients", async () => {
    restoreSession(makeSession("staff"))

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
        HttpResponse.json([makeClinicAccess({ role: "staff" })]),
      ),
    )

    await router.navigate("/team", { replace: true })
    render(<App />)

    await waitFor(() => {
      expect(window.location.pathname).toBe("/patients")
    })
  })

  test("allows active admin session to access /team", async () => {
    restoreSession(makeSession("admin"))

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
        HttpResponse.json([makeClinicAccess({ role: "admin" })]),
      ),
      http.get(`${TEST_SUPABASE_URL}/rest/v1/clinic_members`, () =>
        HttpResponse.json([]),
      ),
      http.get(`${TEST_SUPABASE_URL}/functions/v1/list-access-requests`, () =>
        HttpResponse.json({ requests: [] }),
      ),
      http.get(`${TEST_SUPABASE_URL}/functions/v1/manage-staff`, () =>
        HttpResponse.json({ members: [] }),
      ),
    )

    await router.navigate("/team", { replace: true })
    render(<App />)

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /team/i })).toBeInTheDocument()
    })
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
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
        HttpResponse.json([
          makeClinicAccess({
            role: "staff",
            member_status: "deactivated",
          }),
        ]),
      ),
    )

    render(<App />)

    expect(
      await screen.findByText("Account Deactivated"),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /sign out/i }))
    expect(signOutSpy).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument()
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

    render(<App />)

    expect(
      await screen.findByRole("heading", { name: /set new password/i }),
    ).toBeInTheDocument()
  })
})

test("staff direct navigation to settings lands on patients without recreating the router", async () => {
  restoreSession(makeSession("staff"))
  await router.navigate("/settings", { replace: true })
  render(<App />)
  expect(await screen.findByRole("heading", { name: "Patients" })).toBeInTheDocument()
  expect(router.state.location.pathname).toBe("/patients")
})
