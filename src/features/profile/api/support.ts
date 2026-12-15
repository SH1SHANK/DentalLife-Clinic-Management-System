import { supabase } from "../../../infrastructure/supabase/client.ts"
import { captureTelemetry } from "@/infrastructure/posthog"

export type SupportCategory = "bug" | "how_to" | "feature_request" | "other"

/**
 * Submit a private support request (authenticated staff only).
 *
 * The message is stored ONLY in public.support_requests (developer
 * triage via the Supabase dashboard). Analytics sees only the
 * structured enums: captureTelemetry fires after the insert is
 * confirmed, with category + source — never the message.
 * Notification to the developer happens server-side (DB trigger ->
 * support-notify Edge Function); a notification failure can never
 * lose the persisted request.
 */
export async function submitSupportRequest(input: {
  category: SupportCategory
  message: string
}): Promise<{ id: string }> {
  if (!supabase) {
    throw new Error("Support is unavailable right now. Please try again later.")
  }
  const message = input.message.trim()
  if (!message || message.length > 2000) {
    throw new Error("Please write a short message (up to 2000 characters).")
  }
  const { data: userData } = await supabase.auth.getUser()
  const userId = userData.user?.id
  if (!userId) {
    throw new Error("You need to be signed in to send a support request.")
  }
  const { data, error } = await supabase
    .from("support_requests")
    .insert({ category: input.category, message, staff_id: userId })
    .select("id")
    .single()
  if (error || !data) {
    throw new Error(
      "Could not send your request. Nothing was lost — please try again.",
    )
  }
  void captureTelemetry("support_request_submitted", {
    source: "in_app",
    category: input.category,
  })
  return { id: data.id }
}
