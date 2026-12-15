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

const appBuildId =
  typeof import.meta.env?.VITE_APP_BUILD_ID === "string"
    ? import.meta.env.VITE_APP_BUILD_ID.trim()
    : undefined

export const sentryConfig = {
  dsn: sentryDsn || undefined,
  // Explicit release wins; otherwise the git-derived build id baked at
  // build time, so events group by deploy without extra configuration.
  release: sentryRelease || appBuildId || undefined,
}
