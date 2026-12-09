import type { ClinicRole } from "../../../shared/lib/clinic-role.ts"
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

export async function loadTeamDirectory(
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<{ requests: AccessRequestRecord[]; members: UserDirectoryRecord[] }> {
  const [reqData, usersData] = await Promise.all([
    adapter.invokeFunction<{ requests?: AccessRequestRecord[] } | null>(
      "list-access-requests",
      { method: "GET" }
    ),
    adapter.invokeFunction<{ members?: UserDirectoryRecord[] } | null>(
      "manage-staff",
      { method: "GET" }
    ),
  ])
  return {
    requests: reqData?.requests ?? [],
    members: usersData?.members ?? [],
  }
}

export async function approveAccessRequest(
  requestId: string,
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<void> {
  await adapter.invokeFunction("approve-access-request", {
    body: { request_id: requestId },
  })
}

export async function rejectAccessRequest(
  requestId: string,
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<void> {
  await adapter.invokeFunction("reject-access-request", {
    body: { request_id: requestId },
  })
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

export async function listPendingAccessRequests(
  limit: number = 3,
  adapter: TeamAdapter = supabaseTeamAdapter
): Promise<{ requests: PendingAccessRequest[]; count: number }> {
  const data = await adapter.invokeFunction<{
    requests?: AccessRequestRecord[]
    count?: number
  } | null>("list-access-requests", { method: "GET" })
  const allRequests = data?.requests ?? []
  const pendingRequests = allRequests.filter((r) => r.status === "pending")
  const requests = pendingRequests.slice(0, limit).map((r) => ({
    id: r.id,
    full_name: r.full_name,
    designation: r.designation,
    requested_at: r.requested_at,
  }))
  return {
    requests,
    count: data?.count ?? pendingRequests.length,
  }
}
