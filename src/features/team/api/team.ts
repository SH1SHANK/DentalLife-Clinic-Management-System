import type { ClinicRole } from "../../../shared/lib/clinic-role.ts"
import { supabase } from "../../../infrastructure/supabase/client.ts"
import { invokeFunction } from "../../../infrastructure/supabase/functions.ts"

export interface AccessRequestRecord {
  id: string
  full_name: string
  email: string
  designation: string | null
  status: "pending" | "approved" | "rejected"
  requested_at: string
  reviewed_at: string | null
}

export interface UserDirectoryRecord {
  id: string
  full_name: string
  email: string
  phone: string | null
  designation: string | null
  avatar_url: string | null
  role: ClinicRole
  status: "active" | "deactivated"
  joined_at: string
  last_login_at: string | null
}

export type StaffMemberAction =
  | "deactivate"
  | "reactivate"
  | "promote_to_admin"
  | "demote_to_staff"

export type TeamDirectory = { requests: AccessRequestRecord[]; members: UserDirectoryRecord[] }
type InvitationResult = { outcome: "authorized" | "existing" | "invited" }

export async function loadTeamDirectory(): Promise<TeamDirectory> {
  if (!supabase) throw new Error("Database client is not configured.")
  const [members, requests] = await Promise.all([
    supabase.from("staff")
      .select("id,full_name,email,phone,designation,avatar_url,role,status,joined_at,last_login_at")
      .order("joined_at"),
    supabase.from("access_requests")
      .select("id,full_name,email,designation,status,requested_at,reviewed_at")
      .order("reviewed_at", { ascending: false, nullsFirst: true })
      .order("requested_at")
      .limit(200),
  ])
  if (members.error) throw members.error
  if (requests.error) throw requests.error
  return {
    members: members.data as UserDirectoryRecord[],
    requests: requests.data as AccessRequestRecord[],
  }
}

export function approveAccessRequest(requestId: string): Promise<InvitationResult> {
  return invokeFunction<InvitationResult>("manage-staff", {
    body: { action: "approve", request_id: requestId },
  })
}

export async function rejectAccessRequest(requestId: string): Promise<void> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { error } = await supabase.rpc("reject_access_request", { p_request_id: requestId })
  if (error) throw error
}

export async function manageStaffMember(
  action: StaffMemberAction,
  memberId: string,
): Promise<void> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { error } = await supabase.rpc("change_staff", {
    p_target_id: memberId,
    p_action: action,
  })
  if (error) throw error
}

export function createStaffMember(
  params: { fullName: string; email: string; designation?: string },
): Promise<InvitationResult> {
  return invokeFunction<InvitationResult>("manage-staff", {
    body: {
      action: "create_staff",
      full_name: params.fullName.trim(),
      email: params.email.trim().toLowerCase(),
      designation: params.designation?.trim() || undefined,
    },
  })
}

export async function submitAccessRequest(
  params: { fullName: string; email: string; designation?: string; message?: string },
): Promise<string> {
  // Password-free by design: credentials are created during onboarding,
  // after an administrator approves and issues an invitation. The Edge
  // Function runs the quota-checked RPC with the service role.
  const res = await invokeFunction<{ outcome?: string; message?: string } | null>(
    "submit-access-request",
    {
      body: {
        full_name: params.fullName.trim(),
        email: params.email.trim().toLowerCase(),
        designation: params.designation?.trim() || undefined,
        message: params.message?.trim() || undefined,
      },
    },
  )
  if (res?.outcome === "validation" || res?.outcome === "rate_limited") {
    throw new Error(res.message || "Could not submit access request.")
  }
  return (
    res?.message ||
    "Your access request has been submitted. The clinic administrator will review your request. If it is approved, you will receive onboarding instructions at this email address."
  )
}

export interface PendingAccessRequest {
  id: string
  full_name: string
  designation: string | null
  requested_at: string
}
