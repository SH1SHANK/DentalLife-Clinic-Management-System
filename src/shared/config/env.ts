const supabaseUrl =
  typeof import.meta.env?.VITE_SUPABASE_URL === "string"
    ? import.meta.env.VITE_SUPABASE_URL
    : undefined
const supabaseAnonKey =
  typeof import.meta.env?.VITE_SUPABASE_ANON_KEY === "string"
    ? import.meta.env.VITE_SUPABASE_ANON_KEY
    : undefined

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabaseConfig = {
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
}
