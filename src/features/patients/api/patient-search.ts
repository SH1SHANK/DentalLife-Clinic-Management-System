import { supabase } from "../../../infrastructure/supabase/client.ts"

export interface PatientSearchQuery {
  query?: string
  limit: number
  select?: string
  paginate?: boolean
}

export interface PatientSearchResult<T> {
  rows: T[]
  hasMore: boolean
}

export interface PatientSearchAdapter {
  queryActivePatients: <T>(params: {
    select: string
    limit: number
    orFilter: string | null
  }) => Promise<T[]>
}

const DEFAULT_SELECT =
  "id, op_number, full_name, age_years, sex, phone, phone_secondary, created_at, updated_at"

function escapePostgrestOrValue(value: string): string {
  return value
    .replace(/[,()]/g, " ")
    .replace(/[\\%_]/g, (ch) => `\\${ch}`)
    .trim()
}

/**
 * Builds the PostgREST `.or(...)` filter for active patient search,
 * normalizing separators for OP number and phone matching.
 */
export function buildPatientSearchFilter(rawQuery: string): string | null {
  const trimmed = rawQuery.trim()
  if (!trimmed) return null
  const safeName = escapePostgrestOrValue(trimmed)
  const safeStripped = escapePostgrestOrValue(trimmed.replace(/[\s\-]/g, ""))
  if (!safeName && !safeStripped) return null
  const nameTerm = safeName || safeStripped
  const codeTerm = safeStripped || safeName
  return `full_name.ilike.%${nameTerm}%,op_number.ilike.%${codeTerm}%,phone.ilike.%${codeTerm}%,phone_secondary.ilike.%${codeTerm}%`
}

export type PatientPrefillField = "phone" | "op_number" | "full_name"

/**
 * Classifies a patient search query into the most likely field for prefilling
 * a new patient registration form.
 */
export function classifyNewPatientPrefill(
  rawQuery: string
): { field: PatientPrefillField; value: string } | null {
  const q = rawQuery.trim()
  if (!q) return null
  if (/^\+?\d[\d\s\-]{5,}$/.test(q)) {
    return { field: "phone", value: q }
  }
  if (/^[A-Za-z0-9\-/]*\d+[A-Za-z0-9\-/]*$/.test(q)) {
    return { field: "op_number", value: q }
  }
  return { field: "full_name", value: q }
}

export const supabasePatientSearchAdapter: PatientSearchAdapter = {
  async queryActivePatients<T>({
    select,
    limit,
    orFilter,
  }: {
    select: string
    limit: number
    orFilter: string | null
  }): Promise<T[]> {
    if (!supabase) {
      throw new Error("Database client is not configured.")
    }
    let req = supabase
      .from("patients")
      .select(select)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(limit)

    if (orFilter) {
      req = req.or(orFilter)
    }

    const { data, error } = await req
    if (error) {
      throw new Error(error.message)
    }
    return (data ?? []) as T[]
  },
}

/**
 * Queries active (non-archived) patients ordered by most recently updated,
 * handling search normalization and optional `limit + 1` pagination.
 */
export async function searchPatients<T>(
  options: PatientSearchQuery,
  adapter: PatientSearchAdapter = supabasePatientSearchAdapter
): Promise<PatientSearchResult<T>> {
  const orFilter = buildPatientSearchFilter(options.query ?? "")
  const shouldPaginate = Boolean(options.paginate && !orFilter)
  const fetchLimit = shouldPaginate ? options.limit + 1 : options.limit

  const rows = await adapter.queryActivePatients<T>({
    select: options.select ?? DEFAULT_SELECT,
    limit: fetchLimit,
    orFilter,
  })

  if (shouldPaginate && rows.length > options.limit) {
    return {
      rows: rows.slice(0, options.limit),
      hasMore: true,
    }
  }

  return {
    rows,
    hasMore: false,
  }
}
