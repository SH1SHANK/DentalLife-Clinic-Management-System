import { z } from "zod"
import { json, serviceClient, withEdgeHandler } from "../_shared/clinic-edge.ts"

/**
 * Public access-request entry point (Pass II overhaul).
 *
 * Deliberately password-free: credentials are created during onboarding
 * after administrator approval issues an invitation. This function only
 * validates input and delegates to the quota-checked
 * submit_access_request RPC via the service role (anon/authenticated
 * EXECUTE is revoked — PR-14). Responses are enumeration-safe: the same
 * confirmation is returned whether or not the email already belongs to a
 * member or has a pending request.
 */
const input = z.strictObject({
  full_name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase().max(254),
  designation: z.string().trim().max(100).optional(),
  message: z.string().trim().max(500).optional(),
})

const CONFIRMATION =
  "Your access request has been submitted. The clinic administrator will review your request. If it is approved, you will receive onboarding instructions at this email address."

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
    const parsed = input.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return json(request, { outcome: "validation", message: "Check the name, email and try again." }, 400, requestId)
    }
    const { full_name, email, designation, message } = parsed.data

    const { data, error } = await serviceClient().rpc("submit_access_request", {
      p_full_name: full_name,
      p_email: email,
      p_designation: designation || null,
      p_message: message || null,
    })
    if (error) throw error
    const outcome = (data as { outcome?: string; message?: string } | null)?.outcome
    const rpcMessage = (data as { message?: string } | null)?.message
    if (outcome === "validation" || outcome === "rate_limited") {
      return json(request, { outcome, message: rpcMessage ?? "Could not submit your request. Please try again later." }, 200, requestId)
    }
    return json(request, { outcome: "ok", message: rpcMessage ?? CONFIRMATION }, 200, requestId)
  })
)
