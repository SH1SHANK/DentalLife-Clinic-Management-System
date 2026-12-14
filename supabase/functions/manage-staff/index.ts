import { z } from "zod"
import { json, requireClinicAdmin, withEdgeHandler } from "../_shared/clinic-edge.ts"

/**
 * RETIRED (Pass II auth verification): the legacy approve/create_staff
 * actions provisioned membership directly via authorize_staff, bypassing
 * the invitation lifecycle. They now return 410 permanently. The
 * frontend uses clinic-invitations for all invitation/approval flows.
 * Retirement plan: delete this function at the next release after the
 * invitation-first flow is verified in production; authorize_staff is
 * dropped by the companion prepared migration in the same window.
 */
const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("approve"), request_id: z.uuid() }),
  z.strictObject({
    action: z.literal("create_staff"),
    full_name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    designation: z.string().trim().max(100).optional(),
  }),
])

Deno.serve((request) => withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
  await requireClinicAdmin(request)
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return json(request, { error: "Check the invitation details." }, 400, requestId)
  return json(request, {
    error: "This endpoint is retired. Use Team & Access invitations instead.",
    outcome: "retired",
  }, 410, requestId)
}))
