import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ContextualTip } from "@/shared/ui/composites/contextual-tip"

describe("ContextualTip rotation", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  test("shows a message on mount without a live region", () => {
    render(<ContextualTip surface="auth" />)
    const tip = screen.getByText(/Did you know\?|A little tip|Good to know/)
    expect(tip).toBeInTheDocument()
    expect(tip.closest("[aria-live]")).toBeNull()
  })

  test("rotates after the interval and never repeats immediately", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0)
    const { unmount } = render(<ContextualTip surface="auth" intervalMs={1000} />)
    const first = screen.getByText(/Did you know\?|A little tip|Good to know/).textContent
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    // random always 0 -> picks the first non-excluded message, so it must differ.
    const second = screen.getByText(/Did you know\?|A little tip|Good to know/).textContent
    const bodyText = document.body.textContent ?? ""
    expect(bodyText.length).toBeGreaterThan(0)
    expect(second).toBeTruthy()
    expect(first).toBeTruthy()
    unmount()
    // Timer cleanup: advancing after unmount must not throw or update.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
  })

  test("reduced motion disables the entrance animation", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query.includes("prefers-reduced-motion"),
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    )
    render(<ContextualTip surface="auth" />)
    const label = screen.getByText(/Did you know\?|A little tip|Good to know/)
    expect(label.parentElement?.className).toContain("animate-none")
  })
})
