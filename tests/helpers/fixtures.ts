import type { Session } from "@supabase/supabase-js"
import type { ClinicRole } from "@/features/auth"
import type { ClinicAccessState } from "@/features/auth/api/types"

export const SYNTHETIC_CLINIC_ID = "00000000-0000-0000-0000-000000000001"

export function makeClinicAccess(
  overrides: Partial<ClinicAccessState> = {},
): ClinicAccessState {
  return {
    clinic_id: SYNTHETIC_CLINIC_ID,
    role: "staff",
    member_status: "active",
    full_name: "Dr. Asha Rao",
    email: "staff@dentallife.test",
    phone: null,
    designation: "Dentist",
    avatar_url: null,
    access_request_status: null,
    ...overrides,
  }
}

export function makeSession(role: ClinicRole = "staff", email?: string): Session {
  const resolvedEmail = email ?? `${role}@dentallife.test`
  return {
    access_token: "synthetic-jwt-token",
    refresh_token: "synthetic-refresh-token",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
    user: {
      id: `user-${role}-1`,
      aud: "authenticated",
      role: "authenticated",
      email: resolvedEmail,
      app_metadata: {},
      user_metadata: {},
      created_at: "2026-12-09T00:00:00.000Z",
    },
  }
}

export const SYNTHETIC_PATIENT = {
  id: "a1111111-1111-4111-8111-111111111101",
  op_number: "OP-2026-0501",
  full_name: "Lakshmi Srinivasan",
  age_years: 58,
  date_of_birth: null,
  age_recorded_at: "2026-12-09T00:00:00.000Z",
  sex: "Female",
  phone: "+919840012345",
  phone_secondary: null,
  email: "lakshmi.srinivasan@example.com",
  address: "18, Kutchery Road, Mylapore, Chennai",
  blood_group: "O+",
  medical_alerts: "Type 2 diabetes",
  general_notes: "Synthetic test patient",
  archived_at: null,
  created_at: "2026-12-09T04:00:00.000Z",
  updated_at: "2026-12-09T04:00:00.000Z",
}
