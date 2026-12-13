import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const patientFilesKeys = {
  all: (identity: QueryIdentity) => ["patient-files", ...queryIdentityKey(identity)] as const,
  patient: (identity: QueryIdentity, patientId: string) =>
    [...patientFilesKeys.all(identity), "patient", patientId] as const,
  signedUrl: (identity: QueryIdentity, storagePath: string) =>
    [...patientFilesKeys.all(identity), "signed-url", storagePath] as const,
}

export const patientFilesPolicy = {
  staleTime: 30_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const

/** Signed URLs live 300s server-side; refetch well before expiry. */
export const signedUrlPolicy = {
  staleTime: 240_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
