import * as React from "react"
import { getPatientFileUrl } from "../api/patient-files"

/**
 * Signs a Storage object URL and keeps it bound to the requested path. A stale
 * response for a previous path can never render against the current one, and
 * the cleanup flag drops results that arrive after unmount.
 */
export function useSignedFileUrl(
  storagePath: string | null,
  expiresInSeconds = 300,
): string | null {
  const [entry, setEntry] = React.useState<{
    path: string
    url: string
  } | null>(null)

  React.useEffect(() => {
    if (!storagePath) return
    let active = true
    void getPatientFileUrl(storagePath, expiresInSeconds)
      .then((url) => {
        if (active && url) setEntry({ path: storagePath, url })
      })
      .catch(() => {
        // A preview failure is non-fatal; the thumbnails remain usable.
      })
    return () => {
      active = false
    }
  }, [storagePath, expiresInSeconds])

  return storagePath && entry?.path === storagePath ? entry.url : null
}
