import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import { AccessStatusScreen } from "@/features/auth/components/AccessStatusScreen"
import { LoginCard } from "@/features/auth/components/LoginCard"

describe("Auth UI components", () => {
  test("LoginCard validates required email/password and switches between auth modes", async () => {
    const user = userEvent.setup()
    render(<LoginCard initialMode="sign_in" />)

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /sign in/i }))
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
    render(<LoginCard initialMode="update_password" />)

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

    const { rerender } = render(
      <AccessStatusScreen
        reason="pending"
        userEmail="new.staff@dentallife.test"
        onRefreshStatus={onRefresh}
        onSignOut={onSignOut}
      />,
    )

    expect(screen.getByText("Awaiting Administrator Approval")).toBeInTheDocument()
    expect(screen.getByText("new.staff@dentallife.test")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /check status/i }))
    expect(onRefresh).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole("button", { name: /sign out/i }))
    expect(onSignOut).toHaveBeenCalledTimes(1)

    rerender(
      <AccessStatusScreen
        reason="deactivated"
        userEmail="old.staff@dentallife.test"
        onSignOut={onSignOut}
      />,
    )
    expect(screen.getByText("Account Deactivated")).toBeInTheDocument()
  })
})
