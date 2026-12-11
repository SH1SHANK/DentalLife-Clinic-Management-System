import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const appointmentsKeys = {
  all: (identity: QueryIdentity) => ["appointments", ...queryIdentityKey(identity)] as const,
  range: (identity: QueryIdentity, from: string, to: string) =>
    [...appointmentsKeys.all(identity), "range", from, to] as const,
  monthDates: (identity: QueryIdentity, from: string, to: string) =>
    [...appointmentsKeys.all(identity), "month-dates", from, to] as const,
}

export const appointmentsPolicy = {
  staleTime: 30_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
