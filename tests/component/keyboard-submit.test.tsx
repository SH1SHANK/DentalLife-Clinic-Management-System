import { fireEvent, renderHook } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { useModEnterSubmit } from "@/shared/lib/keyboard"

describe("useModEnterSubmit", () => {
  test("fires on Cmd/Ctrl+Enter only, and never while reauth-suspended", () => {
    const onSubmit = vi.fn()
    renderHook(() => useModEnterSubmit(true, onSubmit))

    fireEvent.keyDown(window, { key: "Enter" })
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(window, { key: "Enter", metaKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(2)

    // Suspended workspace (route guard marker): shortcut must not
    // submit clinical writes behind the reauthentication overlay.
    const marker = document.createElement("div")
    marker.setAttribute("data-reauth-suspended", "")
    document.body.appendChild(marker)
    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(2)
    marker.remove()

    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(3)
  })

  test("does not fire while disabled", () => {
    const onSubmit = vi.fn()
    renderHook(() => useModEnterSubmit(false, onSubmit))
    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true })
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
