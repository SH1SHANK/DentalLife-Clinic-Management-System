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

const sentryDsn =
  typeof import.meta.env?.VITE_SENTRY_DSN === "string"
    ? import.meta.env.VITE_SENTRY_DSN.trim()
    : undefined
const sentryRelease =
  typeof import.meta.env?.VITE_SENTRY_RELEASE === "string"
    ? import.meta.env.VITE_SENTRY_RELEASE.trim()
    : undefined

export const sentryConfig = {
  dsn: sentryDsn || undefined,
  release: sentryRelease || undefined,
}
