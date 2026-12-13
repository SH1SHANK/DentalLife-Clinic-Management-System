# Phase 13.4.1 Report — Core workspace redesign & visual correction

## Header shadow — root cause and correction

Traced to the Phase 13.2 change that put `shadow-elev-3` on the sticky
shell header: the 32px ambient layer at 16% alpha read as a heavy diffuse
band under the header, worst against light page backgrounds. Fixed **at
the shared source** (`shell-header.tsx`): header is now border-only
separation (`border-b border-border-subtle` on white), consistent with
flat-by-default structural surfaces. No route-specific overrides. Verified
in Ardia screenshots before/after on dashboard, record, and directory.

## Patients directory

- Rows ~96px → ~52px: compact `py-2` cells, single-line demographics,
  identity cell restructured (name primary, OP number muted below).
- Recorded age no longer wraps the row: calculated ages render plain
  (`34 yrs · M`), historical ages render `58 yrs (rec) · F` with the full
  "58 yrs recorded 9 Dec 2026 · Female" label in the cell `title`. No data
  was altered and no DOBs fabricated.
- Columns redistributed with intentional widths + responsive hiding
  (Last visit ≥lg, Next/Registered ≥xl); table-fixed removed.
- **Last visit / Next appointment** are populated by two set-based batch
  queries (`loadPatientDirectoryExtras`, visits desc + scheduled future
  appointments asc, first per patient) — no per-row requests.
- Toolbar: search flexes with a clear (×) action when populated; count
  stays right-aligned; New Patient remains the single shell-header action.
- Row actions menu (always visible, keyboard/touch accessible): View
  record, Edit details, Call patient (when a phone exists). Row click
  still navigates; menu/button clicks don't double-navigate.
- Mobile list keeps the same data/logic with the compact demographic line.

## Patient record

- Masthead compacted (name at display size reduced, meta inline); the
  duplicate "All patients" back link removed (shell breadcrumb covers
  return); Archive/Restore moved into an overflow menu so clinical
  actions (Book, Edit) dominate.
- Sentence-case section headings replace tracked uppercase; visit field
  labels likewise naturalised. Diagnosis no longer duplicated as both
  headline and field.
- Metrics strip is now operational: Next appointment (lead) · Last visit ·
  Active treatment (name + status) · Files **only when files exist**.
- Past appointments still marked `scheduled` are labelled "past due"
  without being restated. Treatments sort active-first. Empty states are
  compact dashed panels. Workspace widened (`max-w-[1400px]`).

## Dashboard

- Removed the duplicated "Next" chip from the daily header row — the hero
  band is the single authoritative next-appointment presentation.
- Hourly DayTrack section renders only at ≥3 appointments today (below
  that the hero + schedule carry the same information); component kept for
  busy days.
- Awaiting-access figure and rail section render only when requests are
  actually pending (and permitted) — no permanent empty admin panels.
- Schedule column no longer stretches to rail height (`items-start`);
  Week ahead strip anchors the page bottom. Recently registered capped at
  3 with a "View all patients" route.
- Data: added one batch `week` query (next-7-days scheduled) to the
  existing snapshot — no extra endpoints, no schema change.

## Ardia inspection (actual)

- Directory: compact rows, single-line demographics, populated
  Last/Next columns, actions menus, integrated search — verified locally.
- Record: breadcrumb + compact masthead + operational strip + timeline +
  past-due label verified locally.
- Dashboard: no DayTrack band at 1 appointment, no awaiting panels, hero
  band present, week strip present; header shadow gone.
- Production: deployment `4246f5fb` confirmed as production via API;
  Ardia profile needed extra navigations for the service-worker update
  (documented PWA behavior), after which the new build serves.
- Mobile viewport emulation remains unavailable in this Ardia build;
  responsive structure (hidden columns, stacked rail) is unchanged
  except as noted.

## Dependencies / schema

None adopted or removed. No schema changes. Obsolete: DayTrack is now
conditional (component retained for busy days); the header elevation
treatment from 13.2 was reverted at source.

## Commit

Implementation: `e918ba7` on `feat/post-phase-11-work`
("feat(phase13.4.1): core workspace redesign for directory, record, dashboard");
deployed to Cloudflare Pages production per standing authorization; this
report follows. Not merged.
