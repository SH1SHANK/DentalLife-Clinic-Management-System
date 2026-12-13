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

interface PatientSearchPatterns {
  name: string
  code: string
}

export interface PatientSearchAdapter {
  queryActivePatients: <T>(params: {
    select: string
    limit: number
    patterns: PatientSearchPatterns | null
  }) => Promise<T[]>
}

const DEFAULT_SELECT =
  "id, op_number, full_name, date_of_birth, legacy_age_years, legacy_age_recorded_at, sex, phone, phone_secondary, created_at, updated_at"

function escapeSearchTerm(value: string): string {
  return value
    .replace(/[\\%_]/g, (ch) => `\\${ch}`)
    .trim()
}

/**
 * Builds literal SQL substring patterns and normalizes separators for OP and phone matching.
 */
export function buildPatientSearchPatterns(rawQuery: string): PatientSearchPatterns | null {
  const trimmed = rawQuery.trim()
  if (!trimmed) return null
  const safeName = escapeSearchTerm(trimmed)
  const safeStripped = escapeSearchTerm(trimmed.replace(/[\s-]/g, ""))
  if (!safeName && !safeStripped) return null
  const nameTerm = safeName || safeStripped
  const codeTerm = safeStripped || safeName
  return { name: `%${nameTerm}%`, code: `%${codeTerm}%` }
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
  if (/^\+?\d[\d\s-]{5,}$/.test(q)) {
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
    patterns,
  }: {
    select: string
    limit: number
    patterns: PatientSearchPatterns | null
  }): Promise<T[]> {
    if (!supabase) {
      throw new Error("Database client is not configured.")
    }
    let query = supabase.from("patients").select(select).is("archived_at", null)
    if (patterns) {
      // PostgREST's .or() takes raw filter syntax. Quote values separately
      // from SQL pattern escaping so commas, quotes and parentheses are data.
      const name = JSON.stringify(patterns.name)
      const code = JSON.stringify(patterns.code)
      const filters = [
        `full_name.ilike.${name}`,
        `op_number.ilike.${code}`,
        `phone.ilike.${code}`,
        `phone_secondary.ilike.${code}`,
      ]
      if (code !== name) filters.push(`op_number.ilike.${name}`)
      query = query.or(filters.join(","))
    }
    const { data, error } = await query
      .order("updated_at", { ascending: false })
      .order("id")
      .limit(limit)
    if (error) throw error
    return data as T[]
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
  const patterns = buildPatientSearchPatterns(options.query ?? "")
  const shouldPaginate = Boolean(options.paginate && !patterns)
  const fetchLimit = shouldPaginate ? options.limit + 1 : options.limit

  const rows = await adapter.queryActivePatients<T>({
    select: options.select ?? DEFAULT_SELECT,
    limit: fetchLimit,
    patterns,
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
