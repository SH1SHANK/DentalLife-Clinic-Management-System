import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { Link, MemoryRouter } from "react-router"
import { Button } from "@/shared/ui/primitives/button"

describe("Button", () => {
  test("loading disables and announces busy with a spinner", () => {
    render(<Button loading>Saving</Button>)
    const button = screen.getByRole("button", { name: /saving/i })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute("aria-busy", "true")
  })

  test("asChild renders the child element without Slot errors", () => {
    render(
      <MemoryRouter>
        <Button asChild variant="primary">
          <Link to="/calendar">Open in calendar</Link>
        </Button>
      </MemoryRouter>,
    )
    const link = screen.getByRole("link", { name: "Open in calendar" })
    expect(link).toHaveAttribute("href", "/calendar")
  })

  test("forwards ref to the underlying button element", () => {
    const ref = { current: null as HTMLButtonElement | null }
    render(<Button ref={ref}>Ref target</Button>)
    expect(ref.current).toBeInstanceOf(HTMLButtonElement)
    expect(ref.current?.textContent).toContain("Ref target")
  })

  test("asChild with loading still renders a single slotted child", () => {
    render(
      <MemoryRouter>
        <Button asChild loading>
          <Link to="/calendar">Open in calendar</Link>
        </Button>
      </MemoryRouter>,
    )
    expect(screen.getByRole("link", { name: "Open in calendar" })).toBeInTheDocument()
  })
})
