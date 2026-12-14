import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, expect, test, vi } from "vitest"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers.ts"
import { server } from "../../../../tests/mocks/server.ts"
import { restoreSession } from "../../../../tests/helpers/auth.ts"
import { makeSession } from "../../../../tests/helpers/fixtures.ts"
import { TestProviders } from "../../../../tests/helpers/TestProviders.tsx"
import { InviteAcceptPage } from "./InviteAcceptPage"

const TOKEN = "a".repeat(64)

const VALID_PREVIEW = {
  valid: true,
  reason: "ok",
  email: "priya@dentallife.test",
  recipient_name: "Priya Sharma",
  role: "staff",
  expires_at: "2026-12-20T10:00:00+05:30",
  clinic_name: "DentalLife",
  inviter_name: "Dr. Asha",
  message: null,
}

function renderPage(token = TOKEN) {
  return render(
    <MemoryRouter initialEntries={[`/invite/accept?token=${token}`]}>
      <Routes>
        <Route path="/invite/accept" element={<InviteAcceptPage />} />
      </Routes>
    </MemoryRouter>,
    { wrapper: TestProviders },
  )
}

function mockValidate(payload: Record<string, unknown>) {
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/validate_invitation`, () => HttpResponse.json(payload)),
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  window.sessionStorage.clear()
  window.localStorage.clear()
})

test("shows verified invitation preview and scrubs the token from the URL", async () => {
  mockValidate(VALID_PREVIEW)
  renderPage()

  expect(await screen.findByText(/Priya Sharma/)).toBeInTheDocument()
  expect(screen.getAllByText(/Staff member/).length).toBeGreaterThan(0)
  expect(screen.getByText(/Join DentalLife/)).toBeInTheDocument()
  expect(window.sessionStorage.getItem("dentallife:invite-token")).toBe(TOKEN)
})

test("expired invitation shows a dedicated recovery state", async () => {
  mockValidate({ valid: false, reason: "expired" })
  renderPage()

  expect(await screen.findByText(/Invitation expired/)).toBeInTheDocument()
  expect(screen.getByText(/Ask your clinic administrator to generate a replacement link/)).toBeInTheDocument()
  expect(screen.getByRole("button", { name: /go to sign in/i })).toBeInTheDocument()
})

test("signed-in invitee accepts and lands on the welcome state", async () => {
  mockValidate(VALID_PREVIEW)
  let acceptedToken: string | null = null
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/accept_clinic_invitation`, async ({ request }) => {
      const body = (await request.json()) as { p_token?: string }
      acceptedToken = body.p_token ?? null
      return HttpResponse.json({ staff_id: "11111111-1111-4111-8111-111111111111", role: "staff", email: "staff@dentallife.test" })
    }),
  )
  restoreSession(makeSession("staff"))
  const user = userEvent.setup()
  renderPage()

  const accept = await screen.findByRole("button", { name: /accept invitation/i }, { timeout: 10_000 })
  await user.click(accept)

  expect(await screen.findByText(/Membership activated/)).toBeInTheDocument()
  expect(acceptedToken).toBe(TOKEN)
  expect(window.sessionStorage.getItem("dentallife:invite-token")).toBeNull()
  expect(screen.getByRole("button", { name: /enter workspace/i })).toBeInTheDocument()
})

test("email mismatch surfaces the guidance to continue with the invited email", async () => {
  mockValidate(VALID_PREVIEW)
  server.use(
    http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/accept_clinic_invitation`, () =>
      HttpResponse.json(
        { code: "42501", message: "Use the email address this invitation was sent to." },
        { status: 403 },
      ),
    ),
  )
  restoreSession(makeSession("staff"))
  const user = userEvent.setup()
  renderPage()

  const accept = await screen.findByRole("button", { name: /accept invitation/i }, { timeout: 10_000 })
  await user.click(accept)

  expect(
    await screen.findByText(/sent to a different email address/i),
  ).toBeInTheDocument()
})

test("invited email is prefilled and locked in the account form", async () => {
  mockValidate(VALID_PREVIEW)
  renderPage()

  const emailInput = await screen.findByLabelText(/email/i)
  expect(emailInput).toHaveValue("priya@dentallife.test")
  expect(emailInput).toHaveAttribute("readonly")
  expect(screen.getByText(/sent to this email/i)).toBeInTheDocument()
})

test("empty email in preview (older RPC) leaves the field editable", async () => {
  mockValidate({ ...VALID_PREVIEW, email: "" })
  renderPage()

  const emailInput = await screen.findByLabelText(/email/i)
  expect(emailInput).not.toHaveAttribute("readonly")
})

test("already-registered signup routes to sign-in instead of confirmation state", async () => {
  mockValidate(VALID_PREVIEW)
  server.use(
    http.post(`${TEST_SUPABASE_URL}/auth/v1/signup`, () =>
      HttpResponse.json({ user: { id: "u1", identities: [] }, session: null }),
    ),
  )
  const user = userEvent.setup()
  renderPage()

  await screen.findByLabelText(/email/i)
  await user.type(screen.getByLabelText("Password"), "password123")
  await user.type(screen.getByLabelText(/confirm password/i), "password123")
  await user.click(screen.getByRole("button", { name: /create account and continue/i }))

  expect(await screen.findByText(/account with this email already exists/i)).toBeInTheDocument()
  expect(screen.getByRole("button", { name: /sign in and continue/i })).toBeInTheDocument()
})

test("token recovers from persistent storage when session storage is empty (OAuth return)", async () => {
  mockValidate(VALID_PREVIEW)
  window.localStorage.setItem("dentallife:invite-token:persist", TOKEN)
  renderPage("")

  expect(await screen.findByText(/Priya Sharma/)).toBeInTheDocument()
})
