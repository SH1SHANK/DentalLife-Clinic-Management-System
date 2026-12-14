import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shared/styles/index.css'
import { App } from '@/app/App'
import { initWorkspacePreferences } from '@/shared/lib/preferences'

initWorkspacePreferences()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
