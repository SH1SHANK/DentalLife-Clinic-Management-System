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
  rejection_reason: string | null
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
  created_at: string
  last_login_at: string | null
}

export type StaffMemberAction =
  | "deactivate"
  | "reactivate"
  | "promote_to_admin"
  | "demote_to_staff"

export type TeamAdapter = { invokeFunction: typeof invokeFunction }

export const supabaseTeamAdapter: TeamAdapter = { invokeFunction }

type TeamDirectory = { requests: AccessRequestRecord[]; members: UserDirectoryRecord[] }

export async function loadTeamDirectory(): Promise<TeamDirectory> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase.rpc("get_team_directory")
  if (error) throw new Error(error.message)
  return data as unknown as TeamDirectory
}

export async function approveAccessRequest(
  requestId: string,
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<void> {
  await adapter.invokeFunction("approve-access-request", {
    body: { request_id: requestId },
  })
}

export async function rejectAccessRequest(requestId: string): Promise<void> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { error } = await supabase.rpc("reject_clinic_access_request", { p_request_id: requestId })
  if (error) throw new Error(error.message)
}

export async function manageStaffMember(
  action: StaffMemberAction,
  memberId: string,
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<void> {
  await adapter.invokeFunction("manage-staff", {
    body: { action, member_id: memberId },
  })
}

export async function createStaffMember(
  params: { fullName: string; email: string; designation?: string },
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<void> {
  await adapter.invokeFunction("manage-staff", {
    body: {
      action: "create_staff",
      full_name: params.fullName.trim(),
      email: params.email.trim().toLowerCase(),
      designation: params.designation?.trim() || undefined,
    },
  })
}

export async function submitAccessRequest(
  params: { fullName: string; email: string; designation?: string },
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<string> {
  const data = await adapter.invokeFunction<{ message?: string } | null>(
    "submit-access-request",
    {
      body: {
        full_name: params.fullName.trim(),
        email: params.email.trim().toLowerCase(),
        designation: params.designation?.trim() || undefined,
      },
    }
  )
  return (
    data?.message ||
    "Your access request has been submitted. The clinic administrator will review your request."
  )
}

export interface PendingAccessRequest {
  id: string
  full_name: string
  designation: string | null
  requested_at: string
}
