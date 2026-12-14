# Phase 13.5 Report — Command Palette & productivity engineering

## What changed

- **Patient search ranking:** exact OP match → exact phone match → name
  prefix → multi-token name match → partial. Bounded remote set (10),
  ranked client-side over those results only.
- **Double-filtering removed:** cmdk filtering disabled
  (`shouldFilter={false}`, new primitive forwarding); local commands are
  filtered and ranked manually (label-prefix > label > keywords, token
  matching). Remote patient/appointment results can no longer be hidden
  by a second local filter, and stale rows are gated out the moment the
  query changes (debounce-settled check).
- **Match highlighting** on patient names/phones/OP numbers and command
  labels (exact substring only, safe React composition).
- **Appointment search:** one joined patient-match query + one reason
  query (PostgREST rejects embedded filters inside `or()` — found live),
  merged/deduped, upcoming first then most recent past, bounded to 6.
  Selecting one stores the appointment's date as the calendar cursor
  (per-user session key) and opens Calendar on that date.
- **Contextual commands:** on a patient record — View record, Edit
  details, Call/Email patient; on the directory — Focus patient search;
  everywhere — Toggle sidebar (also `Cmd/Ctrl+\`). Recents now register
  from record visits too (record page), cap raised to 6, single-user
  in-memory map cleared on each record (account-switch safe).
- **Empty query** shows Quick actions (incl. Toggle sidebar with shortcut
  hint), Navigation, and Recents; footer keyboard hints; wider palette
  surface (`sm:max-w-xl`), mobile bottom-sheet retained.
- **Carry-forwards from 13.4.1 acceptance:** directory batch queries stay
  bounded to displayed patient IDs (verified in code); recorded-age cell
  now carries sr-only full text (touch-legible `(rec)` marker plus
  accessible full label); dashboard DayTrack now gates on **distinct
  start-hour count ≥ 3**, not raw appointment count.

## Verification

- Ardia (localhost): empty-query palette, ranked patient results with
  highlighting, appointment results, contextual current-patient group —
  all rendered correctly. An appointments-query error found during
  inspection (embedded `or()` syntax) was fixed by the two-query approach
  and re-verified.
- Deployed to Cloudflare Pages production (`2a615fcb`).
- `typecheck` + `arch:check` pass. Test contracts updated
  (palette component test); suite not run per phase rules.

## Commit

Implementation: `cb52481` on `feat/post-phase-11-work`
("feat(phase13.5): command palette productivity engineering"); this report
follows. Deployed; not merged.

## Remaining limitations

- Appointment search covers a −7d…future window by design (not full history).
- Calendar-contextual commands (view switch/go-to-today) require CalendarPage
  state exposure — deferred; navigation commands cover the basics.
- Drawer swipe and OS reduced-motion remain unexercised in Ardia (as before).
