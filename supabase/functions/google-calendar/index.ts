import { z } from "zod"
import { json, requireClinicAdmin, requireClinicMember, withEdgeHandler } from "../_shared/clinic-edge.ts"
import { connect, disconnect, googleConnectionStatus, invite } from "../_shared/google-calendar.ts"

const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("connect") }),
  z.strictObject({ action: z.literal("disconnect") }),
  z.strictObject({
    action: z.literal("invite"),
    appointmentId: z.uuid(),
    updatedAt: z.iso.datetime({ offset: true }),
  }),
])

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
    const parsed = command.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return json(request, { error: "Invalid calendar request." }, 400, requestId)

    const body = parsed.data
    if (body.action === "status") {
      await requireClinicMember(request)
      return json(request, googleConnectionStatus(), 200, requestId)
    }
    if (body.action === "invite") {
      const { admin } = await requireClinicMember(request)
      const status = await invite(admin, body.appointmentId, body.updatedAt)
      return json(request, { status }, 200, requestId)
    }

    const { admin, user } = await requireClinicAdmin(request)
    if (body.action === "connect") {
      const authorization_url = await connect(admin, user.id)
      return json(request, { authorization_url }, 200, requestId)
    }
    await disconnect(admin, user.id)
    return json(request, { disconnected: true }, 200, requestId)
  })
)
