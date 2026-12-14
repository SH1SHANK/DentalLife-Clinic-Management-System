import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers"
import { server } from "../../../../tests/mocks/server"
import { describe, expect, test, vi } from "vitest"
import { MemoryRouter } from "react-router"
import { AccessStatusScreen } from "@/features/auth/components/AccessStatusScreen"
import { LoginCard } from "@/features/auth/components/LoginCard"

function renderUi(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

describe("Auth UI components", () => {
  test("LoginCard validates required email/password and switches between auth modes", async () => {
    const user = userEvent.setup()
    renderUi(<LoginCard initialMode="sign_in" />)

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Sign in" }))
    await waitFor(() => {
      expect(screen.getByText("Enter your email address.")).toBeInTheDocument()
      expect(screen.getByText("Enter your password.")).toBeInTheDocument()
    })

    await user.click(screen.getByRole("button", { name: /forgot password/i }))
    expect(screen.getByRole("heading", { name: /reset password/i })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /back to sign in/i }))
    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /request access/i }))
    expect(screen.getByRole("heading", { name: /request access/i })).toBeInTheDocument()
  })

  test("LoginCard update_password mode validates matching 8+ char password", async () => {
    const user = userEvent.setup()
    renderUi(<LoginCard initialMode="update_password" />)

    expect(screen.getByRole("heading", { name: /set new password/i })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^new password$/i), "short")
    await user.type(screen.getByLabelText(/confirm password/i), "mismatch")
    await user.click(screen.getByRole("button", { name: /update password/i }))

    await waitFor(() => {
      expect(
        screen.getByText("Password must be at least 8 characters."),
      ).toBeInTheDocument()
    })
  })

  test("AccessStatusScreen renders blocked reasons and triggers refresh/sign-out", async () => {
    const user = userEvent.setup()
    const onRefresh = vi.fn()
    const onSignOut = vi.fn()

    const { rerender } = renderUi(
      <AccessStatusScreen
        reason="pending"
        userEmail="new.staff@dentallife.test"
        onRefreshStatus={onRefresh}
        onSignOut={onSignOut}
      />,
    )

    expect(screen.getByText("Awaiting administrator approval")).toBeInTheDocument()
    expect(screen.getByText("new.staff@dentallife.test")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /check status/i }))
    expect(onRefresh).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole("button", { name: /sign out/i }))
    expect(onSignOut).toHaveBeenCalledTimes(1)

    rerender(
      <MemoryRouter>
        <AccessStatusScreen
          reason="deactivated"
        userEmail="old.staff@dentallife.test"
          onSignOut={onSignOut}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText("Account deactivated")).toBeInTheDocument()
  })

  test("AccessStatusScreen distinguishes unavailable verification from denial", async () => {
    const user = userEvent.setup()
    const onRefresh = vi.fn()
    renderUi(
      <AccessStatusScreen
        reason="unavailable"
        userEmail="staff@dentallife.test"
        onRefreshStatus={onRefresh}
        onSignOut={vi.fn()}
      />,
    )
    expect(screen.getByText("We couldn't verify your access")).toBeInTheDocument()
    expect(screen.getByText("Connection problem")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /check status/i }))
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })
})

test("password reset sends a loopback-origin callback and preserves enumeration-safe feedback", async () => {
  const user = userEvent.setup()
  server.use(http.post(`${TEST_SUPABASE_URL}/auth/v1/recover`, async ({ request }) => {
    expect(new URL(request.url).searchParams.get("redirect_to")).toBe(`${window.location.origin}/reset-password`)
    expect(await request.json()).toMatchObject({ email: "reset@example.com" })
    return HttpResponse.json({ message: "Unknown email" }, { status: 400 })
  }))
  renderUi(<LoginCard initialMode="forgot_password" />)
  await user.type(screen.getByLabelText("Email"), "reset@example.com")
  await user.click(screen.getByRole("button", { name: "Send reset link" }))
  expect(await screen.findByText(/if an account matches that email/i)).toBeInTheDocument()
})

test("access request submits validated fields and shows confirmation", async () => {
  const user = userEvent.setup()
  server.use(http.post(`${TEST_SUPABASE_URL}/functions/v1/submit-access-request`, async ({ request }) => {
    expect(await request.json()).toMatchObject({ full_name: "Synthetic Applicant", email: "apply@example.com", password: "SyntheticPassword123" })
    return HttpResponse.json({ outcome: "ok", message: "The request was accepted." })
  }))
  renderUi(<LoginCard initialMode="request_access" />)
  await user.type(screen.getByLabelText(/full name/i), "Synthetic Applicant")
  await user.type(screen.getByLabelText(/email/i), "apply@example.com")
  await user.type(screen.getByLabelText("Password"), "SyntheticPassword123")
  await user.type(screen.getByLabelText("Confirm password"), "SyntheticPassword123")
  await user.click(screen.getByRole("button", { name: "Submit request" }))
  expect(await screen.findByText(/request was accepted/i)).toBeInTheDocument()
})

test("access request surfaces the rate-limit outcome instead of a generic failure", async () => {
  const user = userEvent.setup()
  server.use(http.post(`${TEST_SUPABASE_URL}/functions/v1/submit-access-request`, () =>
    HttpResponse.json({
      outcome: "rate_limited",
      message: "Too many access requests right now. Please try again later.",
    }),
  ))
  renderUi(<LoginCard initialMode="request_access" />)
  await user.type(screen.getByLabelText(/full name/i), "Synthetic Applicant")
  await user.type(screen.getByLabelText(/email/i), "apply@example.com")
  await user.type(screen.getByLabelText("Password"), "SyntheticPassword123")
  await user.type(screen.getByLabelText("Confirm password"), "SyntheticPassword123")
  await user.click(screen.getByRole("button", { name: "Submit request" }))
  expect(
    await screen.findByText(/too many access requests right now/i),
  ).toBeInTheDocument()
  // Entered values survive the recoverable failure for a later retry.
  expect(screen.getByLabelText(/email/i)).toHaveValue("apply@example.com")
})
