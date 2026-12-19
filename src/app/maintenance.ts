/**
 * Developer-triggered maintenance mode.
 *
 * Two layers, in precedence order:
 * 1. Per-device override (`localStorage dentallife:maintenance-mode`):
 *    - `"on"`  — this device always sees the maintenance page
 *      (developer preview on a production build).
 *    - `"off"` — this device bypasses maintenance even when the
 *      global flag is on (developer keeps working during rollout).
 * 2. Build-time global flag `VITE_MAINTENANCE_MODE=true`: every
 *    device sees the maintenance page. This is the release-time
 *    switch — set it, rebuild/redeploy, users are held at the
 *    maintenance page; unset it and redeploy to reopen.
 *
 * URL parameters (applied once in main.tsx, then stripped):
 *   ?maintenance=on       store "on"  (preview on this device)
 *   ?maintenance=off      store "off" (bypass on this device)
 *   ?maintenance=default  clear the override (fall back to global)
 *
 * The gate lives in App.tsx before the router/auth providers, so
 * the maintenance page renders signed-out and cannot be bypassed
 * by navigation. Nothing here touches clinical state or sessions.
 */

const STORAGE_KEY = "dentallife:maintenance-mode"
const PARAM = "maintenance"

export type MaintenanceOverride = "on" | "off" | null

function readOverride(): MaintenanceOverride {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value === "on" || value === "off" ? value : null
  } catch {
    return null
  }
}

function writeOverride(value: MaintenanceOverride): void {
  try {
    if (value === null) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, value)
  } catch {
    // Storage unavailable (private mode): fall back to the
    // build-time flag only — previews simply won't persist.
  }
}

/** Build-time global switch (developer sets before deploy). */
export function isMaintenanceGloballyEnabled(): boolean {
  return import.meta.env.VITE_MAINTENANCE_MODE === "true"
}

/** Optional developer-written line shown on the maintenance page. */
export function maintenanceMessage(): string | null {
  const message = import.meta.env.VITE_MAINTENANCE_MESSAGE?.trim()
  return message ? message : null
}

/** Effective state for this device right now. */
export function isMaintenanceActive(): boolean {
  const override = readOverride()
  if (override === "on") return true
  if (override === "off") return false
  return isMaintenanceGloballyEnabled()
}

/**
 * Apply `?maintenance=on|off|default` once at boot and strip the
 * parameter from the URL (query strings never belong in analytics
 * or shared links). Unknown values are stripped without effect.
 */
export function applyMaintenanceUrlParam(): void {
  try {
    const url = new URL(window.location.href)
    if (!url.searchParams.has(PARAM)) return
    const value = url.searchParams.get(PARAM)
    if (value === "on" || value === "off") writeOverride(value)
    else if (value === "default") writeOverride(null)
    url.searchParams.delete(PARAM)
    window.history.replaceState(window.history.state, "", url.toString())
  } catch {
    // Malformed URL / restricted context: maintenance resolution
    // falls back to storage + build flag.
  }
}
