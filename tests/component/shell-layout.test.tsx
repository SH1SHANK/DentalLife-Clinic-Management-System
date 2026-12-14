import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import { ShellLayout } from "@/app/layout/ShellLayout"
import { renderWithMemoryRouter } from "../helpers/render.tsx"

function renderShell(role: "staff" | "admin" | "super_admin", initialPath = "/patients") {
  const onSignOut = vi.fn()
  const utils = renderWithMemoryRouter(
    [
      {
        element: (
          <ShellLayout
            userEmail={`${role}@dentallife.test`}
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
  test("hides Team nav item for staff and shows it for admin (settings live under Profile)", () => {
    const { unmount } = renderShell("staff")
    expect(screen.getByText("Patients Content")).toBeInTheDocument()
    const sidebar = within(screen.getByRole("navigation", { name: "Navigation" }))
    expect(sidebar.getByRole("link", { name: /patients/i })).toBeInTheDocument()
    expect(sidebar.getByRole("link", { name: /calendar/i })).toBeInTheDocument()
    expect(sidebar.queryByRole("link", { name: /team/i })).not.toBeInTheDocument()
    expect(sidebar.queryByRole("link", { name: /settings/i })).not.toBeInTheDocument()
    expect(sidebar.getByRole("link", { name: /profile/i })).toBeInTheDocument()
    unmount()

    renderShell("admin")
    const adminSidebar = within(screen.getByRole("navigation", { name: "Navigation" }))
    expect(adminSidebar.getByRole("link", { name: /team/i })).toBeInTheDocument()
    expect(adminSidebar.queryByRole("link", { name: /settings/i })).not.toBeInTheDocument()
    expect(adminSidebar.getByRole("link", { name: /profile/i })).toBeInTheDocument()
  })

  test("bottom navigation shows primary destinations and capability-gates More", async () => {
    const user = userEvent.setup()
    const { unmount } = renderShell("staff")
    const primary = within(screen.getByRole("navigation", { name: "Primary" }))
    expect(primary.getByRole("link", { name: /today/i })).toBeInTheDocument()
    expect(primary.getByRole("link", { name: /patients/i })).toBeInTheDocument()
    expect(primary.getByRole("link", { name: /patients/i })).toHaveAttribute(
      "aria-current",
      "page",
    )
    await user.click(primary.getByRole("button", { name: /more/i }))
    const sheet = within(await screen.findByRole("dialog"))
    expect(sheet.getByRole("link", { name: /profile/i })).toBeInTheDocument()
    expect(sheet.queryByRole("link", { name: /team/i })).not.toBeInTheDocument()
    expect(sheet.queryByRole("link", { name: /settings/i })).not.toBeInTheDocument()
    unmount()

    renderShell("admin")
    const adminPrimary = within(screen.getByRole("navigation", { name: "Primary" }))
    await user.click(adminPrimary.getByRole("button", { name: /more/i }))
    const adminSheet = within(await screen.findByRole("dialog"))
    expect(adminSheet.getByRole("link", { name: /team/i })).toBeInTheDocument()
    expect(adminSheet.getByRole("link", { name: /clinic administration/i })).toBeInTheDocument()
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

    const sidebar = within(screen.getByRole("navigation", { name: "Navigation" }))
    await user.click(sidebar.getByRole("link", { name: /calendar/i }))
    expect(screen.getByText("Calendar Content")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /account menu/i }))
    await user.click(await screen.findByText(/sign out/i))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })
})
