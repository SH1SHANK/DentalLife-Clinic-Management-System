# Changelog

All notable user-facing changes to DentalLife are recorded here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions are SemVer tags on the exact deployed commit (see
[Release procedure](docs/RELEASE_PROCEDURE.md)).

## v1.1.0 — interactive calendar, onboarding, final-audit cleanup

### Added

- **Interactive calendar** (day/week time grid): drag an appointment to
  reschedule it, drag its edges to resize, and drag across empty slots
  to create a booking prefilled with the selected range — with
  slot-snapped previews, clinic-hours clamping, overlap/past/outside-hours
  validation messages, Escape-to-cancel, and live announcements.
  Hover actions and context menus expose the same actions; rescheduling
  an emailable appointment asks *"Reschedule and notify patient?"* and
  sends the updated Google invitation on confirmation.
- **First-run onboarding** at `/welcome`: six chapters (welcome,
  connected-day demo, role workspace, personalization, drag demo, done)
  with fictional demo data that cannot touch clinic records, deep-link
  and pending-save protections so the tour never hijacks a return
  navigation, replay from Profile, and surface-scoped guided-discovery
  tips after the tour. See [onboarding](docs/features/onboarding.md).
- **New Visit attachments**: stage clinical files (camera, gallery,
  picker, or drop) inside the visit dialog and attach them to the saved
  visit, with retry-in-place on partial upload failure.
- **File pipeline improvements**: three input sources, local thumbnail
  previews from the picked bitmap, SHA-256 checksums on upload/complete,
  EXIF stripping (phone GPS never leaves the device), an hourly sweep
  of abandoned upload reservations with admin-visible cleanup status,
  and thumbnail rows for saved files.
- **Structural skeleton loading** across dashboard, patients, and shell
  surfaces, replacing blank waits with the shape of the coming page.
- **Sentry observability** (frontend + Edge): scrubbed error/log capture
  forwarded through a project-validated Edge tunnel, with admin
  diagnostics (status and a generic test event) in Profile →
  Administration → System details. Unset DSN disables reporting.

### Changed

- **Session continuity**: suspended/deferred sessions resume cleanly,
  deep-link returns are honoured after sign-in, and sign-out is routed
  through the app context (no stale UI after account switches).
- **Pending-save protections**: unsaved work, uploads, and uncertain
  saves register as critical operations, so updates, the onboarding
  gate, and navigation defer instead of interrupting clinical work;
  new-patient intake keeps a session draft, and date fields accept
  pasted common formats.
- Calendar and patient surfaces polish (dirty guards, landing
  highlight, jump-to-now, recovery copy; intent prefetch; coarse-pointer
  targets; saved-state flashes; confirm-dialog focus/pending states).

### Fixed

- Google Calendar status now probes the real connection, transient
  failures retry and surface re-auth clearly, and cleanup/auth-token
  visibility was corrected; patient-file upload abort paths and the
  native file-chooser activation in-gesture were fixed.

### Known limitations

- **Month-view appointment pills are not draggable** (deferred; use
  day/week drag or the appointment dialog).
- **No appointment audit log**: drag moves are recorded only as the
  appointment's resulting times/status on its row.
- **Backup posture unchanged**: there is still no application-managed
  backup system; recovery depends on the Supabase plan for the database
  and R2 files have no independent-file backup, and a restore drill has
  not yet been performed (see
  [maintenance](docs/operations/maintenance.md) and the
  [readiness register](docs/PRODUCTION_READINESS.md)).
