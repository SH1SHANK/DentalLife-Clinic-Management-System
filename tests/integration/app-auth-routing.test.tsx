import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, test, vi } from "vitest"
import { App } from "@/app/App"
import { supabase } from "@/infrastructure/supabase/client"
import { makeClinicAccess, makeSession } from "../helpers/fixtures.ts"
import { TEST_SUPABASE_URL } from "../mocks/handlers.ts"
import { server } from "../mocks/server.ts"

function mockRestoredSession(session: ReturnType<typeof makeSession>) {
  if (!supabase) throw new Error("Supabase client must be configured in tests")
  vi.spyOn(supabase.auth, "getSession").mockResolvedValue({
    data: { session: session as never },
    error: null,
  })
  vi.spyOn(supabase.auth, "onAuthStateChange").mockImplementation(() => ({
    data: {
      subscription: {
        id: "sub-test",
        callback: vi.fn(),
        unsubscribe: vi.fn(),
      },
    },
  }))
}

describe("App auth, session restoration & role-based routing (MSW)", () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, "", "/")
  })

  test("restores active staff session, renders Overview, and redirects /team to /patients", async () => {
    mockRestoredSession(makeSession("staff"))

    server.use(
      http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
        HttpResponse.json([makeClinicAccess({ role: "staff" })]),
      ),
    )

    window.history.replaceState({}, "", "/team")
    render(<App />)

    await waitFor(() => {
      expect(window.location.pathname).toBe("/patients")
    })
  })

  test("allows active admin session to access /team", async () => {
    mockRestoredSession(makeSession("admin"))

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

    window.history.replaceState({}, "", "/team")
    render(<App />)

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /team/i })).toBeInTheDocument()
    })
    expect(window.location.pathname).toBe("/team")
  })

  test("shows AccessStatusScreen for deactivated user and signs out", async () => {
    if (!supabase) throw new Error("Supabase client must be configured in tests")
    const user = userEvent.setup()
    mockRestoredSession(makeSession("staff", "deactivated@dentallife.test"))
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
  })

  test("enters update_password mode on PASSWORD_RECOVERY auth event", async () => {
    if (!supabase) throw new Error("Supabase client must be configured in tests")
    const session = makeSession("staff")
    vi.spyOn(supabase.auth, "getSession").mockResolvedValue({
      data: { session: null },
      error: null,
    })
    vi.spyOn(supabase.auth, "onAuthStateChange").mockImplementation((cb) => {
      queueMicrotask(() => cb("PASSWORD_RECOVERY", session as never))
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
