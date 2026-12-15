import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { useStagedPatientFiles } from "@/features/patient-files"
import type { StagedPatientFile } from "@/features/patient-files"

function makeStagedFile(
  overrides: Partial<StagedPatientFile> = {},
): StagedPatientFile {
  const blob = new Blob(["image"], { type: "image/jpeg" })
  return {
    localId: "local-1",
    file: new File([blob], "molar.jpg", { type: "image/jpeg" }),
    processedBlob: blob,
    processedExt: "jpg",
    processedMime: "image/jpeg",
    previewUrl: "blob:preview-1",
    thumbUrl: null,
    isPdf: false,
    category: "clinical_photo",
    description: "",
    visitId: "",
    sizeBytes: blob.size,
    status: "queued",
    progress: 0,
    operationId: "op-1",
    phase: "pending",
    inputSource: "files",
    ...overrides,
  }
}

describe("useStagedPatientFiles", () => {
  const createObjectURL = vi.fn(() => "blob:recreated")
  const revokeObjectURL = vi.fn()

  beforeEach(() => {
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    })
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  test("revokes the preview when a file is removed and recreates it on restore", () => {
    const { result } = renderHook(() => useStagedPatientFiles())
    const item = makeStagedFile()

    act(() => result.current.add([item]))
    expect(result.current.files).toHaveLength(1)

    act(() => result.current.remove(item))
    expect(result.current.files).toHaveLength(0)
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")

    act(() => result.current.restore(item))
    expect(result.current.files).toHaveLength(1)
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(result.current.files[0]?.previewUrl).toBe("blob:recreated")
  })

  test("drops an uploaded file and revokes its preview", () => {
    const { result } = renderHook(() => useStagedPatientFiles())
    const item = makeStagedFile()

    act(() => result.current.add([item]))
    act(() =>
      result.current.applyProgress({
        localId: item.localId,
        status: "uploaded",
        progress: 100,
        phase: "finalized",
      }),
    )

    expect(result.current.files).toHaveLength(0)
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")
    expect(result.current.hasPending).toBe(false)
  })

  test("tracks failed uploads as pending so the form stays dirty", () => {
    const { result } = renderHook(() => useStagedPatientFiles())
    const item = makeStagedFile()

    act(() => result.current.add([item]))
    act(() =>
      result.current.applyProgress({
        localId: item.localId,
        status: "failed",
        progress: 0,
        phase: "pending",
        error: "Network error",
      }),
    )

    expect(result.current.files[0]?.status).toBe("failed")
    expect(result.current.files[0]?.error).toBe("Network error")
    expect(result.current.hasPending).toBe(true)
  })

  test("restore clears the revoked thumbUrl so rows fall back to the recreated preview", () => {
    const { result } = renderHook(() => useStagedPatientFiles())
    const item = makeStagedFile({ thumbUrl: "blob:thumb-1" })

    act(() => result.current.add([item]))
    act(() => result.current.remove(item))
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:thumb-1")

    act(() => result.current.restore(item))
    expect(result.current.files[0]?.previewUrl).toBe("blob:recreated")
    expect(result.current.files[0]?.thumbUrl).toBeNull()
  })

  test("remove, reset and unmount abort in-flight upload controllers", () => {
    const { result, unmount } = renderHook(() => useStagedPatientFiles())
    const item = makeStagedFile()
    act(() => result.current.add([item]))

    const removedSignal = result.current.signalFor(item.localId)
    act(() => result.current.remove(item))
    expect(removedSignal.aborted).toBe(true)

    act(() => result.current.add([item]))
    const resetSignal = result.current.signalFor(item.localId)
    act(() => result.current.reset())
    expect(resetSignal.aborted).toBe(true)
    expect(result.current.files).toHaveLength(0)

    act(() => result.current.add([item]))
    const unmountSignal = result.current.signalFor(item.localId)
    unmount()
    expect(unmountSignal.aborted).toBe(true)
  })

  test("revokes previews on unmount", () => {
    const { result, unmount } = renderHook(() => useStagedPatientFiles())
    act(() => result.current.add([makeStagedFile()]))

    unmount()

    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")
  })
})
