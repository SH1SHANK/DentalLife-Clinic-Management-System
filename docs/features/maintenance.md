# Maintenance page (developer-triggered)

`src/app/MaintenancePage.tsx` + `src/app/maintenance.ts`: when
maintenance is active, `App.tsx` renders the holding page **before**
the auth/router providers — it works signed-out, blocks navigation,
and keeps PWA update handling alive. Route `/maintenance` also
renders the same page directly (handy for preview/bookmarks).

## Triggering it

Precedence (highest first):

1. **Per-device override** — `localStorage dentallife:maintenance-mode`
   - `on` — this device always sees the maintenance page.
   - `off` — this device bypasses maintenance (developer keeps
     working while everyone else is held).
2. **Build-time global flag** — `VITE_MAINTENANCE_MODE=true` in the
   environment at build time. Set it, rebuild/redeploy, and every
   user is held at the page. Unset and redeploy to reopen.
   Optional: `VITE_MAINTENANCE_MESSAGE="…"` adds one developer line
   to the page.

## Preview / bypass URLs (developer devices)

- `?maintenance=on` — preview the page on this device (stored).
- `?maintenance=off` — bypass on this device even if the global
  flag is on (stored).
- `?maintenance=default` — clear the override; follow the global flag.

The parameter is applied once at boot (`main.tsx`) and stripped
from the URL immediately.

## Notes

- The page is fully static (no queries, no telemetry): it renders
  even when Supabase/PostHog are unreachable.
- Clinical state is untouched; sessions are preserved — users land
  back in the app when the flag lifts and the page reloads.
- Motion is CSS-only (`.err-*` loops in
  `src/shared/styles/index.css`), gated to
  `prefers-reduced-motion: no-preference`; the animated icons
  (Flaticon WebPs in `public/animated-icons/`, see its
  `CREDITS.md`) swap to `-static` twins for reduced-motion users,
  with hand-drawn SVG scenes as load-error fallbacks.
