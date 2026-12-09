---
version: 1
slug: "src-pages-dashboardpage-tsx"
primary_target: "src/pages/DashboardPage.tsx"
related_targets: []
---

# Overview surface — "/"

## Scope and mode

Operate. First surface of the whole-app visual-world replacement. Other routes inherit the world's type, palette, density, and signature move; navigation and controls stay standard.

## Audience and job

The doctor opens the app to start the day: how many appointments today and what is next, who is waiting for access, how large the active caseload is, and who registered recently. One screen, read top-down in seconds, before opening patients or the calendar.

## Constraints

- Palette stays: clinical blue #2a77a3 family, blue-tinted neutrals, existing status token pairs; the pink patient-form scope is untouched.
- Data comes only from existing Supabase tables (patients, appointments, access_requests); no invented claims or placeholder metrics.
- Standard web controls, navigation, and table semantics; the world lends type, palette, density, and one signature move.

## Direction contract

THESIS: The clinic's day read as an evidence-journal record — measured, ranked, and current — refusing the equal stat-card row.
OWN-WORLD: Blue-tinted paper neutrals, hairline rules instead of shadows, small-caps tracked kickers, tabular figures on a shared baseline, one blue ink accent and existing status inks.
STORY: In five seconds the doctor knows today's load, the next appointment, who awaits access, and how the caseload moves; then acts.
FIRST VIEWPORT: A dated masthead strip; one shared measure field with today's appointments ranked largest, then active patients, upcoming, awaiting access, and registrations this week; below, today's schedule as a dense time-gutter table with a live now-rule, and a right rail for upcoming appointments, the access queue, and recent registrations.
FORM: Clinical Journal Page — grounded candidate 1 of 7, taken as the IMPECCABLE'S PICK card. seed:57b6144b7c73d627
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Direction update (2026-12-09, explicit user brief)

The user asked for colour, personality, and personalisation on this surface; the calm editorial register stays, with two explicit commitments:
- One tinted functional band per screen (ink-wash masthead) plus status inks in the day timeline data graphic and queue accents. No gradients, no glass.
- Personalisation: greeting derived from the clinic profile name (with email fallback) and time of day, a day summary line, and role-aware access queue.
- The day timeline is the surface's colour moment: appointment blocks painted with the status token pairs on a ledger-low ground, with the now-rule in clinical ink.
