import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { notifyError } from "@/shared/lib/toast"
import { Toaster } from "@/shared/ui/primitives/sonner"

// Phase 10.2: the Toaster is lazy-loaded in src/app/App.tsx. Sonner's store
// replays toasts emitted before the Toaster subscribes, so authentication
// and startup failures must still surface when notify* runs first.
describe("lazy Toaster startup reliability", () => {
  test("a toast emitted before the Toaster mounts is displayed after mount", async () => {
    notifyError("Could not sign out. Please try again.")
    render(<Toaster />)
    expect(
      await screen.findByText("Could not sign out. Please try again."),
    ).toBeInTheDocument()
  })
})
