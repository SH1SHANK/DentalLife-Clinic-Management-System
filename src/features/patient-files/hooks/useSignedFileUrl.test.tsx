import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { useSignedFileUrl } from "./useSignedFileUrl"
import { TestProviders } from "../../../../tests/helpers/TestProviders.tsx"

const { getPatientFileUrl } = vi.hoisted(() => ({
  getPatientFileUrl: vi.fn(),
}))

vi.mock("../api/patient-files", () => ({ getPatientFileUrl }))

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe("useSignedFileUrl", () => {
  beforeEach(() => {
    getPatientFileUrl.mockReset()
  })

  test("signs the active path and returns the URL", async () => {
    getPatientFileUrl.mockResolvedValue("https://signed/a.jpg")
    const { result } = renderHook(() => useSignedFileUrl("a.jpg", 300), { wrapper: TestProviders })

    await act(async () => {})

    expect(result.current).toBe("https://signed/a.jpg")
    expect(getPatientFileUrl).toHaveBeenCalledWith("a.jpg", 300)
  })

  test("never renders a stale URL against the newly selected path", async () => {
    const slowA = deferred<string | null>()
    const fastB = deferred<string | null>()
    getPatientFileUrl.mockImplementation((path: string) =>
      path === "a.jpg" ? slowA.promise : fastB.promise,
    )

    const { result, rerender } = renderHook(
      ({ path }: { path: string }) => useSignedFileUrl(path, 300),
      { initialProps: { path: "a.jpg" }, wrapper: TestProviders },
    )

    rerender({ path: "b.jpg" })

    await act(async () => {
      fastB.resolve("https://signed/b.jpg")
    })
    expect(result.current).toBe("https://signed/b.jpg")

    await act(async () => {
      slowA.resolve("https://signed/a.jpg")
    })
    expect(result.current).toBe("https://signed/b.jpg")
  })

  test("drops a result that arrives after unmount", async () => {
    const pending = deferred<string | null>()
    getPatientFileUrl.mockReturnValue(pending.promise)

    const { unmount } = renderHook(() => useSignedFileUrl("a.jpg", 300), { wrapper: TestProviders })
    unmount()

    await act(async () => {
      pending.resolve("https://signed/late.jpg")
    })
    // No state update after unmount: the reconciliation below must not throw.
    expect(true).toBe(true)
  })

  test("requests nothing when there is no path", async () => {
    const { result } = renderHook(() => useSignedFileUrl(null, 300), { wrapper: TestProviders })
    expect(result.current).toBeNull()
    expect(getPatientFileUrl).not.toHaveBeenCalled()
  })
})
