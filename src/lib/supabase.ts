import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "../types/database.ts"

const supabaseUrl =
  typeof import.meta.env?.VITE_SUPABASE_URL === "string"
    ? import.meta.env.VITE_SUPABASE_URL
    : undefined
const supabaseAnonKey =
  typeof import.meta.env?.VITE_SUPABASE_ANON_KEY === "string"
    ? import.meta.env.VITE_SUPABASE_ANON_KEY
    : undefined

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase: SupabaseClient<Database> | null =
  supabaseUrl && supabaseAnonKey
    ? createClient<Database>(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null
