import type { Session } from "@supabase/supabase-js"

import type { ClinicRole } from "../../../shared/lib/clinic-role.ts"

export type { ClinicRole }

export interface ClinicAccessState {
  role: ClinicRole | null
  member_status: "active" | "deactivated" | null
  full_name: string | null
  email: string | null
  phone: string | null
  designation: string | null
  avatar_url: string | null
  haptics_enabled: boolean | null
  access_request_status: "none" | "pending" | "approved" | "rejected" | null
}

export interface AuthActionError {
  message: string
  status?: number
}

export type AuthSession = Session

export interface ActiveAccess {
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
  | "unavailable"
  | "verification_failed"

export type AuthState =
  | { status: "initializing" }
  | {
      status: "signed_out"
      /**
       * "expired" when an established session ended without a user-initiated
       * sign-out in this tab (refresh failure, revocation). Lets the sign-in
       * screen explain itself instead of silently presenting a bare form,
       * and is the only signed-out reason eligible for the suspended-
       * workspace reauthentication flow in the route guard.
       * "signed_out_elsewhere" when the shared session token was removed in
       * another tab (explicit sign-out there): not eligible for suspension
       * in steady state, so a cross-tab sign-out destroys this tab's
       * workspace (a same-tick SIGNED_OUT may briefly read as "expired"
       * before the storage event lands, then self-corrects).
       */
      reason?: "expired" | "signed_out_elsewhere"
    }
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
