import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shared/styles/index.css'
import { App } from '@/app/App'
import { prefetchRouteChunk } from '@/app/RoutePages'
import { getWorkspacePreferences, initWorkspacePreferences } from '@/shared/lib/preferences'

initWorkspacePreferences()

// Warm the landing route's chunk before first paint settles the auth
// waterfall (access check -> layout -> page chunk -> data).
prefetchRouteChunk(getWorkspacePreferences().landingPage)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
