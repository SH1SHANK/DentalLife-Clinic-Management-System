import { supabase } from "../../../infrastructure/supabase/client.ts"

/**
 * Invitation onboarding API (Pass II overhaul). All Supabase access for the
 * invite-accept page lives here so pages never import the client directly
 * (architecture boundary: only infrastructure and feature api layers may).
 * Membership decisions are made by the accept_clinic_invitation RPC from
 * the verified Auth identity — nothing here sends a role.
 */

export interface InvitationPreview {
  reason: "ok" | "invalid" | "expired" | "revoked" | "accepted"
  /** Bound invitee email (ok-state only); prefills the locked email field. */
  email: string
  recipientName: string
  role: string
  expiresAt: string
  clinicName: string
  inviterName: string | null
  message: string | null
}

export async function validateInvitation(token: string): Promise<InvitationPreview> {
  if (!supabase) throw new Error("Authentication is not configured.")
  const { data, error } = await supabase.rpc("validate_invitation", { p_token: token })
  if (error || !data || typeof data !== "object") throw new Error("validation failed")
  const payload = data as Record<string, unknown>
  const reason = payload.reason
  if (reason !== "ok" && reason !== "invalid" && reason !== "expired" && reason !== "revoked" && reason !== "accepted") {
    throw new Error("validation failed")
  }
  return {
    reason,
    email: typeof payload.email === "string" ? payload.email : "",
    recipientName: typeof payload.recipient_name === "string" ? payload.recipient_name : "",
    role: typeof payload.role === "string" ? payload.role : "staff",
    expiresAt: typeof payload.expires_at === "string" ? payload.expires_at : "",
    clinicName: typeof payload.clinic_name === "string" ? payload.clinic_name : "DentalLife",
    inviterName: typeof payload.inviter_name === "string" ? payload.inviter_name : null,
    message: typeof payload.message === "string" ? payload.message : null,
  }
}

export async function acceptInvitation(token: string): Promise<{ role: string }> {
  if (!supabase) throw new Error("Authentication is not configured.")
  const { data, error } = await supabase.rpc("accept_clinic_invitation", { p_token: token })
  if (error) throw new Error(error.message)
  const role = (data as { role?: string } | null)?.role
  return { role: typeof role === "string" ? role : "staff" }
}

export async function signUpForInvitation(
  email: string,
  password: string,
): Promise<{ hasSession: boolean; alreadyRegistered: boolean }> {
  if (!supabase) throw new Error("Authentication is not configured.")
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/invite/accept` },
  })
  if (error) throw error
  // Supabase obfuscates duplicate signups (no error, no email sent): an
  // empty identities array means the account already exists.
  const alreadyRegistered = Boolean(
    data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0,
  )
  return { hasSession: Boolean(data.session), alreadyRegistered }
}
