import { z } from "zod"
import {
  appUrl,
  json,
  requireClinicAdmin,
  userClient,
  withEdgeHandler,
} from "../_shared/clinic-edge.ts"

/**
 * Invitation operations (Pass II, manual distribution).
 *
 * DentalLife deliberately has NO server-side invitation email delivery:
 * administrators generate the secure link here and share it themselves
 * (WhatsApp, their own email, SMS, native share — all from the app UI).
 * This function creates/regenerates/revokes invitations through the
 * database RPCs with the caller's JWT (so role authority is enforced in
 * SQL) and returns the one-time plaintext link for immediate sharing.
 * Tokens are stored only as SHA-256 hashes; regeneration is the recovery
 * path for previously shared links.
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
])

interface RpcInvitation {
  id: string
  token: string
  expires_at: string
  email: string
  role: string
}

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
    await requireClinicAdmin(request)
    const parsed = input.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return json(request, { error: "Check the invitation details." }, 400, requestId)
    }
    const body = parsed.data
    const asUser = userClient(request)

    const rpcError = (error: { code?: string; message?: string }) => {
      if (error.code === "42501") return json(request, { error: "Access denied." }, 403, requestId)
      // One-outstanding unique index backstop for create/regenerate races.
      if (error.code === "23505") return json(request, { error: "Another invitation was just issued for this email — refresh and retry." }, 409, requestId)
      if (error.code === "PT409" || error.code === "PT400" || error.code === "PT404") {
        return json(request, { error: error.message ?? "Request could not be completed." }, error.code === "PT404" ? 404 : 409, requestId)
      }
      throw error
    }

    function created(invitation: RpcInvitation) {
      return json(request, {
        outcome: "created",
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          expires_at: invitation.expires_at,
        },
        link: appUrl(`/invite/accept?token=${invitation.token}`),
      }, 200, requestId)
    }

    if (body.action === "revoke") {
      const { error } = await asUser.rpc("revoke_clinic_invitation", { p_invitation_id: body.invitation_id })
      if (error) return rpcError(error)
      return json(request, { outcome: "revoked" }, 200, requestId)
    }

    if (body.action === "regenerate") {
      const { data, error } = await asUser.rpc("regenerate_clinic_invitation", { p_invitation_id: body.invitation_id })
      if (error) return rpcError(error)
      return created(data as RpcInvitation)
    }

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
    return created(data as RpcInvitation)
  })
)
