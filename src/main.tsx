import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shared/styles/index.css'
import { App } from '@/app/App'
import { prefetchRouteChunk } from '@/app/RoutePages'
import { getWorkspacePreferences, initWorkspacePreferences } from '@/shared/lib/preferences'
import { posthogConfig } from '@/shared/config/env'
import posthog from 'posthog-js'
import { PostHogProvider } from '@posthog/react'

// Never initialize with a placeholder key: when the token is missing, leave
// PostHog uninitialized and render the app without the provider.
const posthogEnabled = Boolean(posthogConfig.token) && import.meta.env.MODE !== 'test'

if (posthogEnabled) {
  posthog.init(posthogConfig.token!, {
    api_host: posthogConfig.host,
    defaults: '2026-08-30',
    capture_exceptions: true,
    // Only lines emitted through posthog.logger (see shared/lib/analytics.ts)
    // are exported; console.* autocapture is intentionally left off.
    logs: {
      serviceName: 'dentallife-clinic-web',
      environment: import.meta.env.MODE,
      serviceVersion: import.meta.env.VITE_APP_BUILD_ID || undefined,
    },
  })
} else if (import.meta.env.DEV && import.meta.env.MODE !== 'test') {
  console.error(
    'VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured',
  )
}

initWorkspacePreferences()

// Warm the landing route's chunk before first paint settles the auth
// waterfall (access check -> layout -> page chunk -> data).
prefetchRouteChunk(getWorkspacePreferences().landingPage)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {posthogEnabled ? (
      <PostHogProvider client={posthog}>
        <App />
      </PostHogProvider>
    ) : (
      <App />
    )}
  </StrictMode>,
)
