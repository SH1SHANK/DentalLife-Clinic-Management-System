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


const posthogKey =
  typeof import.meta.env?.VITE_POSTHOG_KEY === "string"
    ? import.meta.env.VITE_POSTHOG_KEY.trim()
    : undefined
const posthogHost =
  typeof import.meta.env?.VITE_POSTHOG_HOST === "string"
    ? import.meta.env.VITE_POSTHOG_HOST.trim()
    : undefined

// Default ingestion route: the Supabase-origin tunnel
// (functions/v1/posthog-tunnel) — direct ingestion POSTs are
// routinely dropped by client blockers. VITE_POSTHOG_HOST overrides
// (e.g. local tunnel testing).
const posthogTunnelHost = supabaseUrl
  ? `${supabaseUrl.replace(/\/$/, "")}/functions/v1/posthog-tunnel`
  : undefined

const appBuildId =
  typeof import.meta.env?.VITE_APP_BUILD_ID === "string"
    ? import.meta.env.VITE_APP_BUILD_ID.trim()
    : undefined

export const posthogConfig = {
  // Public project token (phc_) — safe to ship in the bundle; the
  // app must run identically when it is unset (telemetry no-ops).
  key: posthogKey || undefined,
  host: posthogHost || posthogTunnelHost || "https://us.i.posthog.com",
  // Release identity = git-derived build id (see resolveBuildId).
  release: appBuildId || undefined,
}
