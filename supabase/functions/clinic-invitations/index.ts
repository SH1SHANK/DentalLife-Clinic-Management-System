import { z } from "zod"
import {
  appUrl,
  json,
  logEvent,
  requireClinicAdmin,
  userClient,
  withEdgeHandler,
} from "../_shared/clinic-edge.ts"
import { renderInvitationEmail } from "../_shared/invitation-email.ts"

/**
 * Invitation operations (Pass II overhaul).
 *
 * All authority checks live in the database RPCs (called here with the
 * admin's JWT via userClient so auth.uid()/staff_role() evaluate as the
 * caller). This function adds: link construction, optional transactional
 * email delivery through Resend when configured (RESEND_API_KEY +
 * RESEND_FROM), and delivery-outcome recording. Without a mail provider
 * configured, delivery is manual (copy link / WhatsApp / native share in
 * the app) and reported honestly as "manual" — never as "sent".
 */

const role = z.enum(["staff", "admin"])

const input = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    email: z.email().trim().toLowerCase().max(254),
    recipient_name: z.string().trim().min(2).max(120),
    designation: z.string().trim().max(100).optional(),
    role,
    message: z.string().trim().max(500).optional(),
    expires_hours: z.number().int().min(1).max(168).optional(),
    access_request_id: z.uuid().optional(),
  }),
  z.strictObject({ action: z.literal("regenerate"), invitation_id: z.uuid() }),
  z.strictObject({ action: z.literal("revoke"), invitation_id: z.uuid() }),
  z.strictObject({
    action: z.literal("send"),
    invitation_id: z.uuid(),
    token: z.string().min(32).max(128),
  }),
  z.strictObject({
    action: z.literal("record_delivery"),
    invitation_id: z.uuid(),
    status: z.enum(["sent", "failed", "shared"]),
    error: z.string().trim().max(200).optional(),
  }),
])

type RpcInvitation = {
  id: string
  token: string
  expires_at: string
  email: string
  role: string
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("")
}

function roleLabel(role: string): string {
  return role === "admin" ? "Administrator" : "Staff"
}

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
    const { user, admin } = await requireClinicAdmin(request)
    const parsed = input.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return json(request, { error: "Check the invitation details." }, 400, requestId)
    }
    const body = parsed.data
    const asUser = userClient(request)

    const rpcError = (error: { code?: string; message?: string }) => {
      if (error.code === "42501") return json(request, { error: "Access denied." }, 403, requestId)
      if (error.code === "PT409" || error.code === "PT400" || error.code === "PT404") {
        return json(request, { error: error.message ?? "Request could not be completed." }, error.code === "PT404" ? 404 : 409, requestId)
      }
      throw error
    }

    async function attemptEmail(invitation: RpcInvitation, token: string): Promise<"sent" | "failed" | "manual"> {
      const apiKey = Deno.env.get("RESEND_API_KEY")
      const from = Deno.env.get("RESEND_FROM")
      if (!apiKey || !from) return "manual"

      const [{ data: settings }, { data: inviter }] = await Promise.all([
        admin.from("clinic_settings").select("clinic_name").eq("id", true).maybeSingle(),
        admin.from("staff").select("full_name").eq("id", user.id).maybeSingle(),
      ])
      const { data: row } = await admin
        .from("clinic_invitations")
        .select("recipient_name, message")
        .eq("id", invitation.id)
        .maybeSingle()

      const email = renderInvitationEmail({
        clinicName: settings?.clinic_name ?? "DentalLife",
        recipientName: row?.recipient_name ?? "there",
        inviterName: inviter?.full_name ?? null,
        roleLabel: roleLabel(invitation.role),
        link: appUrl(`/invite/accept?token=${token}`),
        expiresAt: invitation.expires_at,
        message: row?.message ?? null,
      })

      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from,
            to: [invitation.email],
            subject: email.subject,
            html: email.html,
            text: email.text,
          }),
        })
        if (!res.ok) {
          logEvent("warn", "invitation_email_failed", { status: res.status }, requestId)
          return "failed"
        }
        return "sent"
      } catch {
        logEvent("warn", "invitation_email_unreachable", {}, requestId)
        return "failed"
      }
    }

    async function recordDelivery(invitationId: string, status: "sent" | "failed") {
      const { error } = await asUser.rpc("record_invitation_delivery", {
        p_invitation_id: invitationId,
        p_status: status,
        p_error: null,
      })
      if (error) logEvent("warn", "invitation_delivery_record_failed", { status: error.code }, requestId)
    }

    async function finish(invitation: RpcInvitation, token: string) {
      const delivery = await attemptEmail(invitation, token)
      if (delivery === "sent" || delivery === "failed") await recordDelivery(invitation.id, delivery)
      return json(request, {
        outcome: delivery === "sent" ? "sent" : "created",
        delivery,
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          expires_at: invitation.expires_at,
        },
        link: appUrl(`/invite/accept?token=${token}`),
      }, 200, requestId)
    }

    if (body.action === "record_delivery") {
      const { error } = await asUser.rpc("record_invitation_delivery", {
        p_invitation_id: body.invitation_id,
        p_status: body.status,
        p_error: body.error ?? null,
      })
      if (error) return rpcError(error)
      return json(request, { outcome: "recorded" }, 200, requestId)
    }

    if (body.action === "revoke") {
      const { error } = await asUser.rpc("revoke_clinic_invitation", { p_invitation_id: body.invitation_id })
      if (error) return rpcError(error)
      return json(request, { outcome: "revoked" }, 200, requestId)
    }

    if (body.action === "send") {
      const { data: row, error: rowError } = await admin
        .from("clinic_invitations")
        .select("id, email, role, expires_at, token_hash, accepted_at, revoked_at")
        .eq("id", body.invitation_id)
        .maybeSingle()
      if (rowError) throw rowError
      if (!row || row.accepted_at || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
        return json(request, { error: "This invitation is no longer available. Generate a replacement link." }, 409, requestId)
      }
      if ((await sha256Hex(body.token)) !== row.token_hash) {
        return json(request, { error: "Invitation link does not match." }, 409, requestId)
      }
      return finish({ id: row.id, email: row.email, role: row.role, expires_at: row.expires_at, token: body.token }, body.token)
    }

    if (body.action === "regenerate") {
      const { data, error } = await asUser.rpc("regenerate_clinic_invitation", { p_invitation_id: body.invitation_id })
      if (error) return rpcError(error)
      const invitation = data as RpcInvitation
      return finish(invitation, invitation.token)
    }

    // create (direct or via access-request approval)
    const { data, error } = body.access_request_id
      ? await asUser.rpc("approve_access_request_with_invitation", {
          p_request_id: body.access_request_id,
          p_role: body.role,
          p_message: body.message ?? null,
          p_expires_hours: body.expires_hours ?? null,
        })
      : await asUser.rpc("create_clinic_invitation", {
          p_email: body.email,
          p_recipient_name: body.recipient_name,
          p_designation: body.designation ?? null,
          p_role: body.role,
          p_message: body.message ?? null,
          p_expires_hours: body.expires_hours ?? null,
          p_access_request_id: null,
        })
    if (error) return rpcError(error)
    const invitation = data as RpcInvitation
    return finish(invitation, invitation.token)
  })
)
