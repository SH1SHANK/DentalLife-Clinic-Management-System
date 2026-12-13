import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "./database.types.ts"
import {
  isSupabaseConfigured,
  supabaseConfig,
} from "../../shared/config/env.ts"

/**
 * Auth callback error captured synchronously at module init, before the
 * Supabase client parses and strips the URL (Phase 11.8 §9). Only the
 * presence/type of an error is retained — never tokens or descriptions.
 */
export const authCallbackError: { type: string | null } | null = (() => {
  if (typeof window === "undefined") return null
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""))
    const search = new URLSearchParams(window.location.search)
    const hasError =
      hash.get("error") ||
      hash.get("error_description") ||
      search.get("error") ||
      search.get("error_description")
    if (!hasError) return null
    return { type: hash.get("type") ?? search.get("type") }
  } catch {
    return null
  }
})()

export const supabase: SupabaseClient<Database> | null =
  isSupabaseConfigured && supabaseConfig.url && supabaseConfig.anonKey
    ? createClient<Database>(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          experimental: { passkey: true },
        },
      })
    : null

export { isSupabaseConfigured }
