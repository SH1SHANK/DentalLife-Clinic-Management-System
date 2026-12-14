# Settings, profile & PWA

## Purpose

The workspace adapts to each clinician (theme, accent, landing page,
density) while clinic-wide facts (name, hours, working days) stay in one
audited place — and the installed app keeps working as a reliable shell
offline.

## Profile & preferences

`/profile` hosts account identity, avatar (upload or DiceBear pool
pick), passkey management, session management, and workspace preferences.
Preferences persist in one DB-backed store per user (theme, accent,
landing page, sidebar state, calendar defaults, directory columns) and
apply across devices. Status colours never follow the user accent —
they always mean the same clinical thing.

## Clinic Administration

Admins manage the single `clinic_settings` row here: clinic name,
working days, hours, slot interval, out-of-hours allowance. Writes go
through `update_clinic_settings` (admin/super-admin, audited with
before/after values) and take effect on scheduling immediately for new
bookings; historical appointments are never rewritten. The fixed Google
Calendar connection status is shown read-only here — credentials live
only as Edge secrets (see [Google Calendar](../GOOGLE_CALENDAR.md)).

## Security & devices

Passkey registration/authentication runs on Supabase's native WebAuthn
(no custom crypto). Session management offers sign-out-here /
elsewhere / everywhere. Password changes re-verify the current password
and show the zxcvbn strength meter with enforced-requirement checklist.

## PWA behaviour

- **Installable** with manifest shortcuts (New patient, Calendar);
  icons are weight-optimized PNGs.
- **Service worker** (`src/sw.ts`, prompt-update lifecycle): precaches
  only the static shell (hashed JS/CSS, fonts, icons, `index.html`) —
  clinical/API responses are never cached, and there are no runtime
  caching routes. JSZip and zxcvbn dictionary chunks are deliberately
  excluded from precache (online-only by construction).
- **Offline**: the shell loads and shows honest offline/error states;
  mutations simply cannot succeed until reconnected. Navigation falls
  back to network if the precache is ever missing (eviction-safe).
- **Updates**: a new version waits behind an in-app prompt (“A new
  version of DentalLife is ready”) so clinical work is never interrupted
  mid-task; accepting reloads onto the new build.

## Implementation references

- UI: `src/features/profile/`, `src/features/settings/`
- Preferences: `src/shared/lib/preferences.ts`
- PWA: `src/sw.ts`, `src/shared/pwa/`, `vite.config.ts` (`VitePWA` block)
- RPC: `update_clinic_settings`; passkeys via `src/features/auth/api/auth.ts`
