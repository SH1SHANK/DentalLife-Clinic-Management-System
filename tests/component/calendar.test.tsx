import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import { Calendar } from "@/shared/ui/primitives/calendar"

describe("native Calendar", () => {
  test("renders the controlled month with Monday-first weekdays", () => {
    render(
      <Calendar
        mode="single"
        selected={new Date(2026, 11, 10)}
        month={new Date(2026, 11, 1)}
        weekStartsOn={1}
      />,
    )
    expect(screen.getByText("December 2026")).toBeInTheDocument()
    const headers = screen.getAllByRole("columnheader")
    expect(headers.map((h) => h.textContent)).toEqual([
      "M",
      "T",
      "W",
      "T",
      "F",
      "S",
      "S",
    ])
    expect(
      screen.getByRole("button", { name: /Thursday, 10 December 2026/ }),
    ).toHaveAttribute("aria-pressed", "true")
  })

  test("month navigation reports the adjacent month", async () => {
    const user = userEvent.setup()
    const onMonthChange = vi.fn()
    render(
      <Calendar
        mode="single"
        month={new Date(2026, 0, 15)}
        onMonthChange={onMonthChange}
        weekStartsOn={1}
      />,
    )
    await user.click(screen.getByRole("button", { name: "Next month" }))
    expect(onMonthChange).toHaveBeenCalledWith(expect.any(Date))
    const next = onMonthChange.mock.calls[0][0] as Date
    expect(next.getMonth()).toBe(1)
    await user.click(screen.getByRole("button", { name: "Previous month" }))
    const prev = onMonthChange.mock.calls[1][0] as Date
    expect(prev.getMonth()).toBe(11)
    expect(prev.getFullYear()).toBe(2025)
  })

  test("grid is one tab stop with arrow-key navigation", async () => {
    const user = userEvent.setup()
    render(
      <Calendar
        mode="single"
        selected={new Date(2026, 11, 10)}
        month={new Date(2026, 11, 1)}
        weekStartsOn={1}
      />,
    )
    const selected = screen.getByRole("button", {
      name: /Thursday, 10 December 2026/,
    })
    selected.focus()
    expect(selected).toHaveFocus()
    await user.keyboard("{ArrowRight}")
    expect(
      screen.getByRole("button", { name: /Friday, 11 December 2026/ }),
    ).toHaveFocus()
    await user.keyboard("{ArrowDown}")
    expect(
      screen.getByRole("button", { name: /Friday, 18 December 2026/ }),
    ).toHaveFocus()
    await user.keyboard("{Home}")
    expect(
      screen.getByRole("button", { name: /Monday, 14 December 2026/ }),
    ).toHaveFocus()
    // Exactly one day cell is in the tab order.
    const tabbable = screen
      .getAllByRole("gridcell")
      .map((c) => c.querySelector("button"))
      .filter((b) => b?.tabIndex === 0)
    expect(tabbable).toHaveLength(1)
  })

  test("selecting a day reports that date", async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(
      <Calendar
        mode="single"
        month={new Date(2024, 1, 1)}
        onSelect={onSelect}
        weekStartsOn={1}
      />,
    )
    await user.click(
      screen.getByRole("button", { name: /Thursday, 29 February 2024/ }),
    )
    const chosen = onSelect.mock.calls[0][0] as Date
    expect([chosen.getFullYear(), chosen.getMonth(), chosen.getDate()]).toEqual([
      2024, 1, 29,
    ])
  })
})
