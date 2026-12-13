import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const patientFilesKeys = {
  all: (identity: QueryIdentity) => ["patient-files", ...queryIdentityKey(identity)] as const,
  patient: (identity: QueryIdentity, patientId: string) =>
    [...patientFilesKeys.all(identity), "patient", patientId] as const,
  preview: (identity: QueryIdentity, fileId: string | null) =>
    [...patientFilesKeys.all(identity), "preview", fileId] as const,
}

export const patientFilesPolicy = {
  staleTime: 30_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
