import { supabase } from "../../../infrastructure/supabase/client.ts"
import { invokeFunction } from "../../../infrastructure/supabase/functions.ts"

export type ClinicInvitationRole = "staff" | "admin"
export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked"
export type InvitationDeliveryStatus = "not_attempted" | "sent" | "failed" | "shared"

export interface ClinicInvitation {
  id: string
  email: string
  recipient_name: string
  designation: string | null
  role: ClinicInvitationRole
  message: string | null
  created_by: string
  access_request_id: string | null
  created_at: string
  expires_at: string
  accepted_at: string | null
  accepted_user_id: string | null
  revoked_at: string | null
  delivery_attempts: number
  last_delivery_at: string | null
  last_delivery_status: InvitationDeliveryStatus
}

export interface InvitationResult {
  outcome: "created" | "sent"
  delivery: "sent" | "failed" | "manual"
  invitation: { id: string; email: string; role: string; expires_at: string }
  link: string
}

export interface AdminActivityRecord {
  occurred_at: string
  action: string
  entity_type: string | null
  entity_id: string | null
  actor_name: string | null
  actor_role: string | null
}

/** Status is derived from lifecycle timestamps — never stored separately. */
export function invitationStatus(invitation: ClinicInvitation, now: Date = new Date()): InvitationStatus {
  if (invitation.accepted_at) return "accepted"
  if (invitation.revoked_at) return "revoked"
  if (new Date(invitation.expires_at).getTime() <= now.getTime()) return "expired"
  return "pending"
}

const INVITATION_COLUMNS =
  "id,email,recipient_name,designation,role,message,created_by,access_request_id,created_at,expires_at,accepted_at,accepted_user_id,revoked_at,delivery_attempts,last_delivery_at,last_delivery_status"

export async function loadInvitations(): Promise<ClinicInvitation[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("clinic_invitations")
    .select(INVITATION_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(200)
  if (error) throw error
  return data as ClinicInvitation[]
}

export async function loadAdminActivity(limit = 100): Promise<AdminActivityRecord[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase.rpc("list_admin_activity", { p_limit: limit })
  if (error) throw error
  return (data ?? []) as AdminActivityRecord[]
}

export interface CreateInvitationParams {
  email: string
  recipientName: string
  designation?: string
  role: ClinicInvitationRole
  message?: string
  expiresHours?: number
  accessRequestId?: string
}

export function createInvitation(params: CreateInvitationParams): Promise<InvitationResult> {
  return invokeFunction<InvitationResult>("clinic-invitations", {
    body: {
      action: "create",
      email: params.email.trim().toLowerCase(),
      recipient_name: params.recipientName.trim(),
      designation: params.designation?.trim() || undefined,
      role: params.role,
      message: params.message?.trim() || undefined,
      expires_hours: params.expiresHours,
      access_request_id: params.accessRequestId,
    },
  })
}

export function regenerateInvitation(invitationId: string): Promise<InvitationResult> {
  return invokeFunction<InvitationResult>("clinic-invitations", {
    body: { action: "regenerate", invitation_id: invitationId },
  })
}

export async function revokeInvitation(invitationId: string): Promise<void> {
  await invokeFunction("clinic-invitations", {
    body: { action: "revoke", invitation_id: invitationId },
  })
}

export function sendInvitationEmail(invitationId: string, token: string): Promise<InvitationResult> {
  return invokeFunction<InvitationResult>("clinic-invitations", {
    body: { action: "send", invitation_id: invitationId, token },
  })
}

export async function recordInvitationShared(invitationId: string): Promise<void> {
  await invokeFunction("clinic-invitations", {
    body: { action: "record_delivery", invitation_id: invitationId, status: "shared" },
  }).catch(() => undefined)
}

export function tokenFromLink(link: string): string | null {
  try {
    return new URL(link).searchParams.get("token")
  } catch {
    return null
  }
}
