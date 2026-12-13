import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { Progress } from "@/shared/ui/primitives/progress"

describe("Progress", () => {
  test("announces value with clamped scaleX indicator", () => {
    render(<Progress value={42} label="Upload progress" />)
    const bar = screen.getByRole("progressbar", { name: "Upload progress" })
    expect(bar).toHaveAttribute("aria-valuenow", "42")
    expect(bar.querySelector('[data-slot="progress-indicator"]')).toHaveStyle({
      transform: "scaleX(0.42)",
    })
  })

  test("clamps out-of-range values", () => {
    render(<Progress value={140} label="Upload progress" />)
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100")
  })
})
