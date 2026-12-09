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
}

/**
 * Single owner of staged-file state and its object-URL lifecycle. Removed or
 * uploaded previews are revoked immediately; a restore recreates the URL from
 * the retained blob so undo never points at a revoked URL.
 */
export function useStagedPatientFiles(): StagedFilesController {
  const [files, setFiles] = React.useState<StagedPatientFile[]>([])
  const filesRef = React.useRef(files)

  React.useEffect(() => {
    filesRef.current = files
  }, [files])

  React.useEffect(() => {
    return () => {
      for (const item of filesRef.current) revokeStagedPreview(item)
    }
  }, [])

  const add = React.useCallback((items: StagedPatientFile[]) => {
    if (items.length === 0) return
    setFiles((prev) => [...prev, ...items])
  }, [])

  const remove = React.useCallback((item: StagedPatientFile) => {
    revokeStagedPreview(item)
    setFiles((prev) => prev.filter((f) => f.localId !== item.localId))
  }, [])

  const restore = React.useCallback((item: StagedPatientFile) => {
    setFiles((prev) =>
      prev.some((f) => f.localId === item.localId)
        ? prev
        : [...prev, { ...item, previewUrl: createStagedPreview(item) }],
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
                storagePath: update_.storagePath ?? f.storagePath,
                error: update_.error,
              }
            : f,
        ),
      )
    },
    [],
  )

  const reset = React.useCallback(() => {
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
  }
}
