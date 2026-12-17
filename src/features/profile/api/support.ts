import { supabase } from "../../../infrastructure/supabase/client.ts"
import { captureTelemetry } from "@/infrastructure/posthog"

export type SupportCategory = "bug" | "how_to" | "feature_request" | "other"

export interface SubmitSupportInput {
  category: SupportCategory
  message: string
  rating?: number
}

export interface SupportRequestSummary {
  id: string
  category: SupportCategory
  rating: number | null
  status: string
  createdAt: string
}

/**
 * Submit a private support request (authenticated staff only).
 *
 * The message is stored ONLY in public.support_requests (developer
 * triage via the Supabase dashboard). Analytics sees only the
 * structured enums: captureTelemetry fires after the insert is
 * confirmed, with category + source (and rating_bucket when a valid
 * rating was given) — never the message.
 * Notification to the developer happens server-side (DB trigger ->
 * support-notify Edge Function); a notification failure can never
 * lose the persisted request.
 *
 * A rating-only submission (empty message with a valid 1-5 rating)
 * stores the "(rating only)" placeholder because message is NOT NULL
 * with a 1..2000 length check. Invalid ratings are ignored.
 */
export async function submitSupportRequest(
  input: SubmitSupportInput,
): Promise<{ id: string }> {
  if (!supabase) {
    throw new Error("Support is unavailable right now. Please try again later.")
  }
  const rating =
    typeof input.rating === "number" &&
    Number.isInteger(input.rating) &&
    input.rating >= 1 &&
    input.rating <= 5
      ? input.rating
      : undefined
  let message = input.message.trim()
  if (message.length > 2000) {
    throw new Error("Please write a short message (up to 2000 characters).")
  }
  if (!message) {
    if (rating === undefined) {
      throw new Error("Please write a short message (up to 2000 characters).")
    }
    message = "(rating only)"
  }
  const { data: userData } = await supabase.auth.getUser()
  const userId = userData.user?.id
  if (!userId) {
    throw new Error("You need to be signed in to send a support request.")
  }
  const { data, error } = await supabase
    .from("support_requests")
    .insert({
      category: input.category,
      message,
      staff_id: userId,
      ...(rating !== undefined ? { rating } : {}),
    })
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
    ...(rating !== undefined
      ? { rating_bucket: String(rating) as "1" | "2" | "3" | "4" | "5" }
      : {}),
  })
  return { id: data.id }
}

/**
 * The caller's own recent support requests (newest first, max 5).
 * RLS already scopes SELECT to staff_id = auth.uid(); the explicit
 * staff_id filter is belt-and-braces. Never throws: any failure
 * (no client, no user, query error) yields [].
 */
export async function listMySupportRequests(): Promise<SupportRequestSummary[]> {
  try {
    if (!supabase) return []
    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (userError) return []
    const userId = userData.user?.id
    if (!userId) return []
    const { data, error } = await supabase
      .from("support_requests")
      .select("id, category, rating, status, created_at")
      .eq("staff_id", userId)
      .order("created_at", { ascending: false })
      .limit(5)
    if (error || !data) return []
    return data.map((row) => ({
      id: row.id,
      category: row.category as SupportCategory,
      rating: row.rating ?? null,
      status: row.status,
      createdAt: row.created_at,
    }))
  } catch {
    return []
  }
}
