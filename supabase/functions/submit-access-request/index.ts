import { createClient } from "@supabase/supabase-js"
import { z } from "zod"
import { json, logEvent, requiredEnv, serviceClient, withEdgeHandler } from "../_shared/clinic-edge.ts"

const input = z.strictObject({
  full_name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase().max(254),
  designation: z.string().trim().max(100).optional(),
  password: z.string().min(8).max(128),
})

const CONFIRMATION =
  "Your access request has been submitted. The clinic administrator will review your request."
const alreadyExists = /already|registered|exists/i

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
    const parsed = input.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return json(request, { outcome: "validation", message: "Check the name, email and password and try again." }, 400, requestId)
    }
    const { full_name, email, designation, password } = parsed.data

    // 1. Quota-checked, privacy-preserving request insert (anon RPC).
    const anon = createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_ANON_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await anon.rpc("submit_access_request", {
      p_full_name: full_name,
      p_email: email,
      p_designation: designation || null,
    })
    if (error) throw error
    const outcome = (data as { outcome?: string; message?: string } | null)?.outcome
    const rpcMessage = (data as { message?: string } | null)?.message
    if (outcome === "validation" || outcome === "rate_limited") {
      return json(request, { outcome, message: rpcMessage ?? CONFIRMATION }, 200, requestId)
    }

    // 2. Pre-confirmed Auth account with the applicant's chosen password,
    //    so approval needs no invite email. Existing accounts are left
    //    untouched (approval links by verified email as before).
    const admin = serviceClient()
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name },
    })
    if (createError) {
      if (!alreadyExists.test(`${createError.code ?? ""} ${createError.message}`)) {
        logEvent("warn", "access_request_account_failed", { status: createError.status }, requestId)
      }
    } else if (created.user) {
      await admin
        .from("access_requests")
        .update({ approved_user_id: created.user.id })
        .eq("email", email)
        .eq("status", "pending")
    }

    return json(request, { outcome: "ok", message: rpcMessage ?? CONFIRMATION }, 200, requestId)
  })
)
