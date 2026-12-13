/**
 * Identity segment shared by every feature query key (Phase 11.7 §4).
 * Including clinic + user (+ role where authorization changes the payload)
 * prevents cross-account cache exposure and makes equivalent queries for the
 * same identity deduplicate correctly.
 */
export interface QueryIdentity {
  clinicId: string
  userId: string
  role?: string | null
}

export function queryIdentityKey(identity: QueryIdentity): string[] {
  return [identity.clinicId, identity.userId, identity.role ?? ""]
}

export const ANONYMOUS_IDENTITY: QueryIdentity = {
  clinicId: "anonymous",
  userId: "anonymous",
  role: "",
}
