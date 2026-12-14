import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import {
  AppErrorFallback,
  ErrorBoundary,
  RouteErrorContent,
} from "@/app/ErrorBoundary"

function Bomb({ getShouldThrow }: { getShouldThrow: () => boolean }) {
  if (getShouldThrow()) {
    throw new Error("Sensitive clinical failure: patient OP-2026-0501 stack detail")
  }
  return <div>Recovered clinical view</div>
}

describe("ErrorBoundary & resilience fallbacks", () => {
  test("catches render errors, hides stack/clinical details, and recovers on retry", async () => {
    const user = userEvent.setup()
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    let shouldThrow = true
    const onReset = vi.fn(() => {
      shouldThrow = false
    })

    render(
      <ErrorBoundary onReset={onReset}>
        <Bomb getShouldThrow={() => shouldThrow} />
      </ErrorBoundary>,
    )

    const alert = screen.getByRole("alert")
    expect(alert).toBeInTheDocument()
    expect(screen.getByText(/couldn't load/i)).toBeInTheDocument()
    expect(alert.textContent).not.toContain("OP-2026-0501")
    expect(alert.textContent).not.toContain("Sensitive clinical failure")

    await user.click(screen.getByRole("button", { name: /try again/i }))
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(screen.getByText("Recovered clinical view")).toBeInTheDocument()
    consoleSpy.mockRestore()
  })

  test("AppErrorFallback invokes reload callback", async () => {
    const user = userEvent.setup()
    const onReload = vi.fn()
    render(<AppErrorFallback onReload={onReload} />)

    await user.click(screen.getByRole("button", { name: /reload page/i }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  test("RouteErrorFallback renders accessible route recovery UI", () => {
    render(
      <MemoryRouter>
        <RouteErrorContent error={{ status: 404 }} />
      </MemoryRouter>,
    )
    expect(screen.getByRole("alert")).toBeInTheDocument()
    expect(screen.getByText(/detour/i)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /go to overview/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /reload page/i })).toBeInTheDocument()
  })
})
