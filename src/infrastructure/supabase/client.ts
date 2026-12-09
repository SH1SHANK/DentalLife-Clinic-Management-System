import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "./database.types.ts"
import {
  isSupabaseConfigured,
  supabaseConfig,
} from "../../shared/config/env.ts"

export const supabase: SupabaseClient<Database> | null =
  isSupabaseConfigured && supabaseConfig.url && supabaseConfig.anonKey
    ? createClient<Database>(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null

export { isSupabaseConfigured }
