import { z } from "zod"
import { json, requireClinicMember, withEdgeHandler } from "../_shared/clinic-edge.ts"
import { googleConnectionStatus, invite } from "../_shared/google-calendar.ts"

const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({
    action: z.literal("invite"),
    appointmentId: z.uuid(),
    updatedAt: z.iso.datetime({ offset: true }),
  }),
])

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
    // Authorization before body parsing (consistent with every other Edge
    // Function): malformed requests from non-members get 401/403, never a
    // validation oracle, and no parsing work is spent on unauthenticated input.
    const { admin } = await requireClinicMember(request)
    const parsed = command.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return json(request, { error: "Invalid calendar request." }, 400, requestId)

    const body = parsed.data
    if (body.action === "status") {
      return json(request, await googleConnectionStatus(), 200, requestId)
    }
    const status = await invite(admin, body.appointmentId, body.updatedAt)
    return json(request, { status }, 200, requestId)
  })
)
