import * as React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import { ConfirmDialog, FilterMenu } from "@/shared/ui/composites"
import { ShellLayout } from "@/components/layout/ShellLayout"
import { renderWithMemoryRouter } from "../helpers/render.tsx"

function renderShell(initialPath = "/patients") {
  return renderWithMemoryRouter(
    [
      {
        element: (
          <ShellLayout
            userEmail="admin@dentallife.test"
            userFullName="Dr. Admin"
            userRole="admin"
            onSignOut={vi.fn()}
          />
        ),
        children: [
          { path: "/patients", element: <div>Patients Body</div> },
          { path: "/calendar", element: <div>Calendar Body</div> },
        ],
      },
    ],
    [initialPath],
  )
}

describe("Shell interactions, sidebar, drawer, menus & confirm dialog", () => {
  test("toggles sidebar collapse/expand and persists preference", async () => {
    const user = userEvent.setup()
    window.localStorage.removeItem("dentallife:sidebar-collapsed")
    renderShell()

    const collapseBtn = screen.getByRole("button", { name: /collapse sidebar/i })
    expect(collapseBtn).toHaveAttribute("aria-expanded", "true")

    await user.click(collapseBtn)
    const expandBtn = await screen.findByRole("button", {
      name: /expand sidebar/i,
    })
    expect(expandBtn).toHaveAttribute("aria-expanded", "false")
    expect(window.localStorage.getItem("dentallife:sidebar-collapsed")).toBe(
      "1",
    )

    await user.click(expandBtn)
    expect(
      await screen.findByRole("button", { name: /collapse sidebar/i }),
    ).toHaveAttribute("aria-expanded", "true")
    expect(window.localStorage.getItem("dentallife:sidebar-collapsed")).toBe(
      "0",
    )
  })

  test("supports keyboard resizing on sidebar separator", async () => {
    const user = userEvent.setup()
    window.localStorage.setItem("dentallife:sidebar-collapsed", "0")
    window.localStorage.removeItem("dentallife:sidebar-width")
    renderShell()

    const separator = screen.getByRole("separator", { name: /resize sidebar/i })
    const initialWidth = Number(separator.getAttribute("aria-valuenow"))
    separator.focus()
    await user.keyboard("{ArrowRight}")

    await waitFor(() => {
      expect(Number(separator.getAttribute("aria-valuenow"))).toBeGreaterThan(
        initialWidth,
      )
    })
  })

  test("opens mobile drawer, closes on Escape, and restores focus to trigger", async () => {
    const user = userEvent.setup()
    renderShell()

    const openBtn = screen.getByRole("button", { name: /open navigation/i })
    await user.click(openBtn)

    const closeBtn = await screen.findByRole("button", {
      name: /close navigation/i,
    })
    expect(closeBtn).toBeInTheDocument()

    await user.keyboard("{Escape}")
    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: /close navigation/i }),
      ).not.toBeInTheDocument()
    })
    expect(openBtn).toHaveFocus()
  })

  test("ConfirmDialog invokes confirm/cancel and closes on Escape", async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Confirm action?"
        description="This will update the record."
        cancelLabel="Cancel"
        confirmLabel="Proceed"
        onConfirm={onConfirm}
      />,
    )

    expect(screen.getByText("Confirm action?")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /proceed/i }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    await user.keyboard("{Escape}")
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test("FilterMenu selects filter option", async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    function FilterHarness() {
      const [val, setVal] = React.useState("all")
      return (
        <FilterMenu
          label="Status"
          value={val}
          onValueChange={(next) => {
            setVal(next)
            onValueChange(next)
          }}
          options={[
            { value: "all", label: "All" },
            { value: "scheduled", label: "Scheduled" },
          ]}
        />
      )
    }

    render(<FilterHarness />)
    await user.click(screen.getByRole("button", { name: /status/i }))
    await user.click(await screen.findByText("Scheduled"))
    expect(onValueChange).toHaveBeenCalledWith("scheduled")
  })
})
