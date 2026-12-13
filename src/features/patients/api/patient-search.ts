import { supabase } from "../../../infrastructure/supabase/client.ts"
import { isoToKolkataParts } from "../../../shared/lib/date.ts"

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

export interface PatientDirectoryExtras {
  last_visit_at: string | null
  next_start_at: string | null
  next_reason: string | null
}

/**
 * Batch directory enrichment (Phase 13.4.1): latest visit date and next
 * scheduled appointment per patient from two set-based queries total —
 * never per-row requests.
 */
export async function loadPatientDirectoryExtras(
  patientIds: string[],
): Promise<Map<string, PatientDirectoryExtras>> {
  const extras = new Map<string, PatientDirectoryExtras>()
  if (!supabase || patientIds.length === 0) return extras
  for (const id of patientIds) {
    extras.set(id, { last_visit_at: null, next_start_at: null, next_reason: null })
  }
  const [visitsResult, appointmentsResult] = await Promise.all([
    supabase
      .from("visits")
      .select("patient_id, visited_at")
      .in("patient_id", patientIds)
      .order("visited_at", { ascending: false })
      .limit(500),
    supabase
      .from("appointments")
      .select("patient_id, start_at, reason")
      .in("patient_id", patientIds)
      .eq("status", "scheduled")
      .gte("start_at", new Date().toISOString())
      .order("start_at", { ascending: true })
      .limit(500),
  ])
  if (visitsResult.error) throw visitsResult.error
  if (appointmentsResult.error) throw appointmentsResult.error
  for (const row of visitsResult.data ?? []) {
    const entry = extras.get(row.patient_id)
    if (entry && entry.last_visit_at === null) entry.last_visit_at = row.visited_at
  }
  for (const row of appointmentsResult.data ?? []) {
    const entry = extras.get(row.patient_id)
    if (entry && entry.next_start_at === null) {
      entry.next_start_at = row.start_at
      entry.next_reason = row.reason
    }
  }
  return extras
}

export interface PalettePatientResult {
  id: string
  op_number: string
  full_name: string
  phone: string | null
}

/**
 * Session-scoped recent patients for the Command Palette (Phase 13.5).
 * In-memory only, single signed-in user at a time: recording drops every
 * other user's entries so account switches cannot leak recents. Never
 * persisted to browser storage.
 */
const recentPatientsByUser = new Map<string, PalettePatientResult[]>()

export function recordRecentPatient(userId: string, patient: PalettePatientResult) {
  // Preserve the signed-in user's list; drop every other user's entries
  // so an account switch can never leak recents across users.
  const existing = recentPatientsByUser.get(userId) ?? []
  recentPatientsByUser.clear()
  const next = [patient, ...existing.filter((p) => p.id !== patient.id)].slice(0, 6)
  recentPatientsByUser.set(userId, next)
}

export function getRecentPatients(userId: string): PalettePatientResult[] {
  return recentPatientsByUser.get(userId) ?? []
}

export interface PaletteAppointmentResult {
  id: string
  patient_id: string
  patient_name: string
  date: string
  start_at: string
  reason: string | null
  status: string
}

/**
 * Bounded palette appointment search: patient name / OP / reason over a
 * recent+upcoming window in one joined query. Upcoming first, then most
 * recent past. Lives here (not the appointments feature) to keep the
 * palette's imports inside its own feature boundary.
 */
export async function searchAppointmentsForPalette(
  query: string,
): Promise<PaletteAppointmentResult[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const trimmed = query.trim()
  if (!trimmed) return []
  const safe = trimmed.replace(/[\\%_]/g, (ch) => `\\${ch}`)
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const select =
    "id, patient_id, start_at, reason, status, patients(full_name, op_number)"

  // Matched patients first (bounded), then appointments by reason; merged
  // and deduped client-side. PostgREST rejects embedded-resource filters
  // inside or(), so this stays two set-based queries with no N+1.
  const matched = await searchPatients<{ id: string }>({
    query: trimmed,
    limit: 10,
    select: "id",
  })
  const matchedIds = matched.rows.map((r) => r.id)
  const byPatientPromise =
    matchedIds.length > 0
      ? supabase
          .from("appointments")
          .select(select)
          .in("patient_id", matchedIds)
          .gte("start_at", since)
          .order("start_at", { ascending: true })
          .limit(6)
      : Promise.resolve({ data: [] as never[], error: null })
  const [byPatient, byReason] = await Promise.all([
    byPatientPromise,
    supabase
      .from("appointments")
      .select(select)
      .ilike("reason", `%${safe}%`)
      .gte("start_at", since)
      .order("start_at", { ascending: true })
      .limit(6),
  ])
  if (byPatient.error) throw byPatient.error
  if (byReason.error) throw byReason.error

  const byId = new Map<string, PaletteAppointmentResult>()
  for (const row of [...(byPatient.data ?? []), ...(byReason.data ?? [])]) {
    const r = row as unknown as {
      id: string
      patient_id: string
      start_at: string
      reason: string | null
      status: string
      patients: { full_name: string } | { full_name: string }[] | null
    }
    if (byId.has(r.id)) continue
    const patient = Array.isArray(r.patients) ? r.patients[0] : r.patients
    byId.set(r.id, {
      id: r.id,
      patient_id: r.patient_id,
      patient_name: patient?.full_name ?? "Patient",
      date: isoToKolkataParts(r.start_at).date,
      start_at: r.start_at,
      reason: r.reason,
      status: r.status,
    })
  }
  const nowIso = new Date().toISOString()
  const rows = [...byId.values()]
  const upcoming = rows
    .filter((r) => r.start_at >= nowIso)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
  const past = rows
    .filter((r) => r.start_at < nowIso)
    .sort((a, b) => b.start_at.localeCompare(a.start_at))
  return [...upcoming, ...past].slice(0, 6)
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
