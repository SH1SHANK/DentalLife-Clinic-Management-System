# Onboarding & first-run discovery

## Purpose

The first-run tour at `/welcome`: six chapters that orient a new clinic
member without touching real clinical data, plus an optional passkey
scene near the end for eligible users (supported browser, no passkey
yet). The former guided-discovery tips were removed entirely in
v1.7.0.
Onboarding proves nothing about access — it only teaches the surface the
signed-in user already has. See [appointments](appointments.md) for the
real calendar behaviour the drag demo rehearses, and
[settings & PWA](settings-pwa.md) for the preferences the tour writes.

## Chapters

| Step | Chapter | What happens |
| --- | --- | --- |
| 0 | Welcome | Orientation headline; entry point. |
| 1 | Connected day | Interactive demo (`ConnectedDayDemo`) over fictional appointments: Today/Next Up, starting a visit, booking, and the command palette are rehearsed, not executed. |
| 2 | Role workspace | Capability preview filtered to what the signed-in user actually has (see *Role content* below). |
| 3 | Personalize | Live workspace-preference choices (see *Personalization* below). |
| 4 | Drag to reschedule | Interactive demo (`AppointmentDragDemo`) rehearsing the real calendar drag on fictional data. |
| 5 | Done | Finish, or open Team & Access where permitted. |

Progress is persisted on every step change, so leaving mid-tour and
returning resumes at the saved step. **Skip** and **Finish** both mark
the tour done before navigating away (both land on the user's
configured landing page, capability permitting).

Escape skips the tour from any chapter except completion, while
editing a field, or while a demo drag is active.

## Eligibility and lifecycle

Auto-showing is deliberately narrow. The gate
(`OnboardingGate`, rendered by `RequireAuthentication` in its ready
branch only) redirects to `/welcome` only when **all** of these hold:

- the user is signed in with an active staff record (blocked,
  recovery, signed-out, and suspended states never reach the gate);
- the current path is an exact landing surface — `/today`,
  `/patients`, `/calendar`, or `/overview` — so deep links never
  redirect and `/welcome` itself cannot loop;
- no post-sign-in return-to navigation was pending for this sign-in
  episode (the tour never fights a deep-link return), and no critical
  operation (pending save/upload) is active in this tab — evaluation
  is deferred until the count drops to zero;
- the eligibility rule passes:
  `(no marker OR marker is in_progress) AND (justAccepted OR joined_at >= cutoff)`,
  where the cutoff is `2026-12-15T00:00:00Z` (`ONBOARDING_CUTOFF` in
  `src/features/onboarding/model/onboarding.ts`).

Two ways to qualify:

1. **Just accepted.** Accepting a clinic invitation sets a tab-scoped
   `sessionStorage` flag naming that user; the gate consumes (and
   clears) it on read, so it can fire at most once per tab session —
   even if the marker turns out to be `done`. This path does not need
   the `joined_at` fetch.
2. **Joined on/after the cutoff.** The gate fetches only the caller's
   own `staff.joined_at` (fail-closed: any error, missing value, or
   unparseable date means *not* eligible). Members who joined before
   the cutoff keep their existing experience and are never auto-shown
   the tour; they can still replay it from Profile.

A `done` marker never auto-shows again on that device. Unknown or
unparseable join dates fail closed.

```mermaid
stateDiagram-v2
  [*] --> NoMarker: first landing visit on this device
  NoMarker --> InProgress: gate opens /welcome, or page arms step 0
  InProgress --> InProgress: step change persisted
  InProgress --> Done: Skip or Finish
  Done --> InProgress: replay from Profile (resetOnboarding)
  Done --> [*]: never auto-shows again on this device
  NoMarker --> Done: eligible user skips without opening chapters
```

## Role content

Chapter 3 derives its lists from the real capability map
(`hasCapability` in the auth feature), intersected with what the
signed-in user can actually do:

- Your own role's capabilities are listed in full, grouped (Today &
  schedule, Patients, Team & clinic, Account).
- Previewing another role shows only the intersection with your own
  access. Capabilities the other role has that you lack are **counted,
  never named** (e.g. "+3 more Admin capabilities are not included in
  your access"), so the tour never leaks another role's exclusive
  surface to a lower-privileged viewer.
- The preview is labelled preview-only and changes no access; the
  navigation mock likewise shows Team & Access only when the user has
  `team.view`.

## Demo safety

The demos are structurally incapable of reading or writing clinic data:

- Demo data (`src/features/onboarding/demo/demo-data.ts`) is invented
  sample data — "Sample Patient A"…, DEMO ids, fictional reasons —
  placed relative to the current Kolkata time inside a fixed
  09:00–18:00 practice window so the day always looks alive.
- Demo components import only pure presentation helpers (status
  tones, calendar-drag geometry) and a type-only appointment shape;
  no demo code path can call a mutation (verified by import audit
  and by the absence of mutation RPCs in the built demo chunks).
  Demo state lives in local component state only, and every demo
  action is labelled practice ("Practice appointment — not a real
  booking"). Accepted exception (security review S1): the demos
  import the appointments feature barrel, so the shared calendar
  chunk — precached for the whole app — is also loaded on demo
  steps. Mutation capability therefore exists in the loaded code
  exactly as it does on every other authenticated screen; RLS is
  the boundary, and there is no extra network cost.

## Personalization

Chapter 4 writes the **existing** unified workspace preferences
(`src/shared/lib/preferences.ts`) immediately via
`setWorkspacePreference()` — theme, accent, landing page, text size,
density, motion, and default calendar view (Automatic = `null`). There
is no onboarding-specific storage and no new field: every control maps
1:1 to a preference the Profile screen already exposes, applies live
(including to the chapter's own preview), and can be changed later in
Profile. Native radio inputs give arrow-key navigation; choices are
announced via a polite live region.

Workspace preferences are **device-local** (`localStorage`, key
`dentallife:workspace-prefs`), not synced across devices — see
*persistence model* below.

## Replay

Profile → Appearance & preferences offers **Replay the first-run tour
on this device**. Replay calls `resetOnboarding()`, which re-arms only
the onboarding marker at step 0. It deliberately does not reset
workspace preferences, and the next landing-surface visit routes the
user back into `/welcome`.

## Passkey scene (v1.7.0)

Eligible users (passkeys supported, none registered — snapshotted once
when the tour mounts, so progress stays stable) get an optional
passkey scene between the drag demo and completion, reusing the same
registration controller, illustration, and success state as the
post-Google modal and Settings. Skipping it never blocks completion;
already-registered and unsupported users never see it (their tour is
the plain six scenes). Progress denominators derive from the frozen
scene list ("Step X of 6" or "of 7").

## Persistence model and trade-off

| What | Where | Scope |
| --- | --- | --- |
| Tour marker `{status, step}` | `localStorage` key `dentallife:onboarding:v1:<user-id>`, sanitized on every read (unknown statuses discarded, steps clamped 0–6, extra fields dropped) | Per user, per device |
| Passkey adoption state | `localStorage` key `dentallife:passkey-adoption:v1:<user-id>` (prompt count, snooze/dismissed/completed) | Per user, per device |
| Just-accepted flag | `sessionStorage` (`dentallife:onboarding-just-accepted`), consumed on read | Per user, per tab, once |
| `joined_at` eligibility | `staff.joined_at` read under caller RLS, cached per user for the tab lifetime; failures not cached | Server row, own record only |
| Workspace preferences | `localStorage` (`dentallife:workspace-prefs`) | Per device (all users of that browser profile) |

**Trade-off (deliberate):** everything except `joined_at` is
device-local. A user who tours on a clinic desktop and later signs in
on a phone has no marker there and — if they joined on/after the
cutoff, or just accepted an invitation in that tab — will be offered
the tour again on that device. The alternative (a database-backed
per-user marker, like the one the architecture docs previously
described for workspace preferences) would sync completion across
devices but adds a schema/RPC surface for a two-field presentation
marker and breaks the offline/static-shell posture above. The current
model keeps onboarding and personalization entirely client-side,
fail-closed, and removable without a migration; the cost is a possible
repeat tour on a second device, never a wrong-data risk. If
cross-device completion ever becomes a requirement, the marker shape
(`{status, step}`) is already the whole contract a future column or
RPC would need.

When `localStorage` throws (private mode, quota), an in-tab memory
fallback keyed by the same key keeps the tour completable for that tab
instead of re-arming on every landing surface.

## Implementation references

- UI: `src/features/onboarding/` (`pages/OnboardingPage`, `components/OnboardingGate`, chapters, `demo/`, `personalize/`)
- Model/state: `src/features/onboarding/model/onboarding.ts`, `api/onboarding-state.ts`
- Route: `/welcome` (lazy, outside the app shell); gate rendered by the auth guard in `src/app/guards.tsx`
- Replay entry: Profile → Appearance & preferences (`resetOnboarding`)
- Preferences contract: `src/shared/lib/preferences.ts`
- Passkey scene: `components/chapters/PasskeyChapter.tsx` (shared panel/registration in the auth feature)
