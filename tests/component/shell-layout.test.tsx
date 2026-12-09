import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import { ShellLayout } from "@/components/layout/ShellLayout"
import { renderWithMemoryRouter } from "../helpers/render.tsx"

function renderShell(role: "staff" | "admin" | "super_admin", initialPath = "/patients") {
  const onSignOut = vi.fn()
  const utils = renderWithMemoryRouter(
    [
      {
        element: (
          <ShellLayout
            userEmail={`${role}@dentallife.test`}
            userFullName="Dr. Asha Rao"
            userRole={role}
            onSignOut={onSignOut}
          />
        ),
        children: [
          { path: "/", element: <div>Overview Content</div> },
          { path: "/patients", element: <div>Patients Content</div> },
          { path: "/calendar", element: <div>Calendar Content</div> },
          { path: "/team", element: <div>Team Content</div> },
          { path: "/settings", element: <div>Settings Content</div> },
          { path: "/profile", element: <div>Profile Content</div> },
        ],
      },
    ],
    [initialPath],
  )
  return { ...utils, onSignOut }
}

describe("ShellLayout navigation, role visibility & command palette", () => {
  test("hides Team and Settings nav items for staff and shows them for admin", () => {
    const { unmount } = renderShell("staff")
    expect(screen.getByText("Patients Content")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /patients/i })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /calendar/i })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /team/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /settings/i })).not.toBeInTheDocument()
    unmount()

    renderShell("admin")
    expect(screen.getByRole("link", { name: /team/i })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /settings/i })).toBeInTheDocument()
  })

  test("opens and closes command palette with Ctrl+K / Escape", async () => {
    const user = userEvent.setup()
    renderShell("staff")

    await user.keyboard("{Control>}k{/Control}")
    const input = await screen.findByPlaceholderText(/search patients/i)
    expect(input).toBeInTheDocument()

    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/search patients/i)).not.toBeInTheDocument()
    })
  })

  test("navigates across sidebar links and triggers sign out from account menu", async () => {
    const user = userEvent.setup()
    const { onSignOut } = renderShell("admin")

    await user.click(screen.getByRole("link", { name: /calendar/i }))
    expect(screen.getByText("Calendar Content")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /account menu/i }))
    await user.click(await screen.findByText(/sign out/i))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })
})
