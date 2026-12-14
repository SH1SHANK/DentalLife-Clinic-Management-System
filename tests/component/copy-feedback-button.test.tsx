import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, test, vi } from "vitest"
import { CopyFeedbackButton } from "@/shared/ui/composites/copy-feedback-button"

describe("CopyFeedbackButton", () => {
  test("shows copied feedback after a successful copy and resets", async () => {
    const onCopy = vi.fn(async () => true)
    const user = userEvent.setup()
    render(<CopyFeedbackButton label="Copy link" onCopy={onCopy} />)

    await user.click(screen.getByRole("button", { name: /copy link/i }))
    expect(onCopy).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole("button", { name: /copied/i })).toBeInTheDocument()

    await waitFor(
      () => {
        expect(screen.getByRole("button", { name: /copy link/i })).toBeInTheDocument()
      },
      { timeout: 4000 },
    )
  })

  test("failed copy keeps the idle label", async () => {
    const user = userEvent.setup()
    render(<CopyFeedbackButton label="Copy link" onCopy={async () => false} />)
    await user.click(screen.getByRole("button", { name: /copy link/i }))
    expect(screen.getByRole("button", { name: /copy link/i })).toBeInTheDocument()
  })
})
