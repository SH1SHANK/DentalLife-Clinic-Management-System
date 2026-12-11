import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/features/auth"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { getPatientFileUrl } from "../api/patient-files"
import { patientFilesKeys, signedUrlPolicy } from "../api/query-keys"

/**
 * Signs a Storage object URL as a TanStack query keyed by identity + path.
 * A stale response for a previous path can never render against the current
 * one (the key changes with the path), and an account switch clears the
 * cache via the auth fence before any URL can leak across identities.
 */
export function useSignedFileUrl(
  storagePath: string | null,
  expiresInSeconds = 300,
): string | null {
  const { state: authState } = useAuth()
  const identity = useMemo(
    () =>
      authState.status === "ready"
        ? { clinicId: authState.access.clinicId, userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )

  const query = useQuery({
    queryKey: patientFilesKeys.signedUrl(identity, storagePath ?? ""),
    queryFn: () => getPatientFileUrl(storagePath as string, expiresInSeconds),
    enabled: Boolean(storagePath),
    ...signedUrlPolicy,
  })

  return query.data ?? null
}
