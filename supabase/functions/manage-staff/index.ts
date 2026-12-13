import { z } from "zod"
import { appUrl, json, logEvent, requireClinicAdmin, withEdgeHandler } from "../_shared/clinic-edge.ts"

const invitation = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("approve"), request_id: z.uuid() }),
  z.strictObject({
    action: z.literal("create_staff"),
    full_name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    designation: z.string().trim().max(100).optional(),
  }),
])

type Authorization =
  | { outcome: "invite"; email: string; request_id: string | null }
  | { outcome: "authorized" | "existing" | "invited" }

Deno.serve((request) => withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
  const { user, admin } = await requireClinicAdmin(request)
  const parsed = invitation.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return json(request, { error: "Check the invitation details." }, 400, requestId)

  const input = parsed.data
  const params = input.action === "approve"
    ? { p_request: input.request_id }
    : { p_email: input.email, p_name: input.full_name, p_designation: input.designation }

  async function authorize(invited?: { id: string; email: string; requestId: string | null }) {
    const { data, error } = await admin.rpc("authorize_staff", {
      p_actor: user.id,
      ...params,
      ...(invited && { p_request: invited.requestId, p_email: invited.email, p_invited_id: invited.id }),
    })
    if (error) {
      if (error.code === "42501") return json(request, { error: "Access denied." }, 403, requestId)
      if (error.code === "PT409" || error.code === "PT400") {
        return json(request, { error: error.message }, error.code === "PT409" ? 409 : 400, requestId)
      }
      throw error
    }
    return data as Authorization
  }

  let result = await authorize()
  if (result instanceof Response) return result
  if (result.outcome === "invite") {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(result.email, {
      redirectTo: appUrl("/create-account"),
    })
    if (error || !data.user) {
      logEvent("warn", "staff_invitation_unconfirmed", { status: error?.status }, requestId)
      return json(request, { error: "Invitation not confirmed. Retry with the same email." },
        error?.status === 429 ? 429 : 409, requestId)
    }
    result = await authorize({ id: data.user.id, email: result.email, requestId: result.request_id })
    if (result instanceof Response) return result
  }
  return json(request, { outcome: result.outcome }, 200, requestId)
}))
