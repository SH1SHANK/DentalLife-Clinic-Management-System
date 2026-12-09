import type { Session } from "@supabase/supabase-js"

import type { ClinicRole } from "../../../shared/lib/clinic-role.ts"

export type { ClinicRole }

export interface ClinicAccessState {
  clinic_id: string | null
  role: ClinicRole | null
  member_status: "active" | "deactivated" | null
  full_name: string | null
  email: string | null
  phone: string | null
  designation: string | null
  avatar_url: string | null
  access_request_status: "none" | "pending" | "approved" | "rejected" | null
}

export interface AuthActionError {
  message: string
  status?: number
}

export type AuthSession = Session

export interface ActiveAccess {
  clinicId: string
  role: ClinicRole
  fullName: string | null
  email: string | null
  designation: string | null
}

export type BlockedAccessReason =
  | "pending"
  | "rejected"
  | "deactivated"
  | "unauthorized"

export type AuthState =
  | { status: "initializing" }
  | { status: "signed_out" }
  | { status: "recovery"; email: string | null }
  | {
      status: "blocked"
      reason: BlockedAccessReason
      email: string | null
      refreshing: boolean
    }
  | {
      status: "ready"
      userId: string
      access: ActiveAccess
    }
