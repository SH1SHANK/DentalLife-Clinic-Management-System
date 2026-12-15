import * as React from "react"
import type { PatientFileUploadProgress } from "../api/patient-files"
import {
  createStagedPreview,
  revokeStagedPreview,
  type StagedPatientFile,
} from "../model/staged-file"

export interface StagedFilesController {
  files: StagedPatientFile[]
  hasPending: boolean
  hasFiles: boolean
  add: (items: StagedPatientFile[]) => void
  remove: (item: StagedPatientFile) => void
  restore: (item: StagedPatientFile) => void
  update: (localId: string, patch: Partial<StagedPatientFile>) => void
  applyProgress: (update: PatientFileUploadProgress) => void
  reset: () => void
  signalFor: (localId: string) => AbortSignal
  cancel: (localId: string) => void
}

/**
 * Single owner of staged-file state and its object-URL lifecycle. Removed or
 * uploaded previews are revoked immediately; a restore recreates the URL from
 * the retained blob so undo never points at a revoked URL.
 */
export function useStagedPatientFiles(): StagedFilesController {
  const [files, setFiles] = React.useState<StagedPatientFile[]>([])
  const filesRef = React.useRef(files)
  const controllersRef = React.useRef(new Map<string, AbortController>())

  const signalFor = React.useCallback((localId: string) => {
    const existing = controllersRef.current.get(localId)
    if (existing && !existing.signal.aborted) return existing.signal
    const controller = new AbortController()
    controllersRef.current.set(localId, controller)
    return controller.signal
  }, [])

  const cancel = React.useCallback((localId: string) => {
    controllersRef.current.get(localId)?.abort()
  }, [])

  React.useEffect(() => {
    filesRef.current = files
  }, [files])

  React.useEffect(() => {
    const controllers = controllersRef.current
    return () => {
      for (const controller of controllers.values()) {
        controller.abort()
      }
      controllers.clear()
      for (const item of filesRef.current) revokeStagedPreview(item)
    }
  }, [])

  const add = React.useCallback((items: StagedPatientFile[]) => {
    if (items.length === 0) return
    setFiles((prev) => [...prev, ...items])
  }, [])

  const remove = React.useCallback((item: StagedPatientFile) => {
    // Abort first: deleting the controller alone would orphan an
    // in-flight XHR that could still reserve/finalize the file after
    // the user removed it.
    controllersRef.current.get(item.localId)?.abort()
    controllersRef.current.delete(item.localId)
    revokeStagedPreview(item)
    setFiles((prev) => prev.filter((f) => f.localId !== item.localId))
  }, [])

  const restore = React.useCallback((item: StagedPatientFile) => {
    setFiles((prev) =>
      prev.some((f) => f.localId === item.localId)
        ? prev
        : [
            ...prev,
            // remove() revoked thumbUrl too, and the thumb blob is not
            // retained — clear it so rows fall back to the recreated
            // previewUrl instead of a dead blob URL.
            {
              ...item,
              previewUrl: createStagedPreview(item),
              thumbUrl: null,
            },
          ],
    )
  }, [])

  const update = React.useCallback(
    (localId: string, patch: Partial<StagedPatientFile>) => {
      setFiles((prev) =>
        prev.map((f) => (f.localId === localId ? { ...f, ...patch } : f)),
      )
    },
    [],
  )

  const applyProgress = React.useCallback(
    (update_: PatientFileUploadProgress) => {
      if (update_.status === "uploaded") {
        controllersRef.current.delete(update_.localId)
        setFiles((prev) => {
          const uploaded = prev.find((f) => f.localId === update_.localId)
          if (uploaded) revokeStagedPreview(uploaded)
          return prev.filter((f) => f.localId !== update_.localId)
        })
        return
      }
      setFiles((prev) =>
        prev.map((f) =>
          f.localId === update_.localId
            ? {
                ...f,
                status: update_.status,
                progress: update_.progress,
                phase: update_.phase,
                fileId: update_.fileId ?? f.fileId,
                error: update_.error,
              }
            : f,
        ),
      )
    },
    [],
  )

  const reset = React.useCallback(() => {
    // Discarding staged state (e.g. the visit dialog reopening) must
    // also cancel in-flight uploads, not just revoke previews.
    for (const controller of controllersRef.current.values()) {
      controller.abort()
    }
    controllersRef.current.clear()
    setFiles((prev) => {
      for (const item of prev) revokeStagedPreview(item)
      return []
    })
  }, [])

  return {
    files,
    hasPending: files.some((f) => f.status !== "uploaded"),
    hasFiles: files.length > 0,
    add,
    remove,
    restore,
    update,
    applyProgress,
    reset,
    signalFor,
    cancel,
  }
}
