import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shared/styles/index.css'
import { App } from '@/app/App'
import { applyMaintenanceUrlParam } from '@/app/maintenance'
import { prefetchRouteChunk } from '@/app/RoutePages'
import { getWorkspacePreferences, initWorkspacePreferences } from '@/shared/lib/preferences'

initWorkspacePreferences()

// Developer maintenance preview/bypass (?maintenance=on|off|default)
// must resolve before App's first render; the parameter is stripped
// from the URL inside applyMaintenanceUrlParam.
applyMaintenanceUrlParam()

// Warm the landing route's chunk before first paint settles the auth
// waterfall (access check -> layout -> page chunk -> data).
prefetchRouteChunk(getWorkspacePreferences().landingPage)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
