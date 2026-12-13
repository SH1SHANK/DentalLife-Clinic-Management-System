# Phase 11.13 — Typography, Composition and Visual Craftsmanship

Branch: `codex/phase-11-product-experience` (PR #9). No new dependencies;
font changes are subset/precache policy only.

## 1. Audit findings (locations)

Beyond the 11.11 material state (captured in `visual-11.11-state/`):

- **Arbitrary sizes everywhere:** `text-[11px]`, `text-[15px]`, `text-[17px]`
  repeated across shell, dashboard, calendar, patients (31 occurrences in
  8 files) with no semantic naming — hierarchy was tribal knowledge.
- **Labels with `leading-none`** (Label primitive): wrapped labels sat at
  100% line-height, cramped against the field below (Field gap was 12px,
  loosening the wrong gap while tightening the wrong one).
- **Table headers** inherited body size/weight from table text — no
  distinct meta role; header/value hierarchy relied on color alone.
- **Field rhythm inconsistent:** FieldGroup default gap 28px vs forms
  overriding to 16/20px locally; label→input 12px vs input→error 12px
  (error should hug its field).
- **Dashboard meta text** (counts in section headings) was not tabular in
  all spots; figure values already used `editorial-figure` (tabular ✓).
- **Icons** already consistent (Lucide, size-4 in controls, size-5 nav,
  gap-2 in buttons, sidebar active bar) — no decorative icon removal
  candidates found; every icon carries meaning or pairs with a text label.
- **Uppercase** is confined to defined metadata roles (editorial-kicker
  11px tracked, table headers, status chips, section eyebrows in the
  clinical form) — kept as roles, not decoration; headings are sentence
  case. (Review note: this is a deliberate, bounded use, not an eyebrow
  above every heading.)

## 2. Font-family evaluation

Kept **Outfit (headings/display) + Manrope (body/UI)**, both variable,
self-hosted via Fontsource. Evidence: small-size legibility in dense
tables/calendar is strong in Manrope; Outfit's geometric character gives
the product a recognizable voice distinct from Inter-everywhere; both
support tabular figures (`tnum` consumed via `tabular-nums` utilities and
`.editorial-figure`); OFL-licensed; unicode-range subsetting already
limits runtime downloads to latin/latin-ext for this user base. Inter was
evaluated as the credible alternative and rejected: functionally a wash
for this UI, visually more generic, and it would churn every screenshot
baseline for no measured gain. Geist/system stacks rejected on the same
evidence (system rendering varies by platform; Geist adds a family).
Precache trimmed: Manrope cyrillic/greek/vietnamese subset files
(32,004 B) are no longer precached — browsers still fetch them online via
unicode-range when glyphs appear; offline they fall back to system fonts.
Precache drops 58 → 55 entries (2,055 → 2,028 KiB validated).

## 3. Semantic typography specification

Tokens in `@theme` (`--text-*`), consumed as utilities:

| Role | Size/leading | Weight pattern | Used by |
| --- | --- | --- | --- |
| display | 24/30 | semibold, Outfit | auth titles, dashboard greeting |
| dialog | 18/24 | semibold, Outfit, −0.015em | DialogTitle |
| page | 17/22 | semibold | shell header title |
| section | 15/20 | semibold, Outfit | section headings, patient names |
| body | 14/20 | regular/medium | default text, form labels (Label now 14/20) |
| meta | 12/16 | medium/semibold | table headers, metadata, counts (tabular) |
| kicker | 11/14 | semibold uppercase .14em | editorial-kicker metadata only |

All ≥31 prior arbitrary `text-[11px]/[15px]/[17px]` occurrences migrated
to tokens (8 files). Dashboard composition unchanged structurally
(hero → figures → day track → schedule/rail) with hierarchy now tokenized;
the primary metric keeps its larger editorial figure by design (one
deliberate emphasis, not every number a headline).

## 4. Spacing & composition

Field rhythm standardized in the primitive: label→input→error gap 6px
(proximity: error hugs its field), field→field 20px (`FieldGroup`),
group separators 24px (`FieldSet` unchanged). Density: tables comfortable
(40px header, 8px cell padding), calendar compact (existing), forms
comfortable, dashboard airy-by-band. No density toggle introduced.
Grid: content max widths unchanged (forms ≤3xl, auth 420px card);
line lengths for prose remain ≤~65ch where applied.

## 5. Iconography & optical alignment

Audited and retained: Lucide only, stroke consistent via `size-4` default
in buttons (`[&_svg]:size-4`), nav icons size-5 with label below (no
baseline mismatch), checkbox-in-table optical offset already in the Table
primitive (`translate-y-[2px]`), avatar initials centered. No icon removals
(all carry meaning); no new optical pixel offsets added — existing
conventions were already consistent.

## 6. Accessibility & responsive verification

Contrast pairs re-measured in 11.11 stand (tokens changed size/leading,
not colors, except label leading). 200% root-font scaling check captured
(`visual-after/patients-zoom200.png`): layout reflows, sidebar collapses
to hamburger + bottom nav, controls remain operable; **known limitation**
at extreme scaling the patients table card overflows horizontally
(the table scrolls internally but the card itself exceeds the viewport at
200% root size) — pre-existing (not introduced by token migration) and
recorded for 11.14/11.15 rather than silently claimed fixed. Width matrix
320–1920 captured; no new clipping at standard sizes. Heading structure
and landmarks unchanged.

## 7. Font performance

Font files in build: 7 woff2 (Manrope latin 24,532 B + latin-ext 15,160 B
precached; cyrillic/greek/vietnamese 32,004 B online-only; Outfit latin
32,292 B + latin-ext 14,808 B precached). Total precache 55 entries /
2,028 KiB. Entry JS 613,760 B raw / 188,230 B gzip (11.12: 613,765 /
188,232 — unchanged); CSS 119,247 B raw / 23,775 B gzip (+~1.3 KB tokens,
partly offset by token migration). No external font requests exist.
`font-display: swap` from Fontsource defaults; fallback stack is system
sans (metric-similar enough that the swap is unnoticeable at UI sizes in
captures).

## 8. Token consolidation inventory

- 31 arbitrary size occurrences → 7 semantic text tokens.
- Label leading fixed at the primitive (14/20) instead of per-form patches.
- Table-head meta role centralized in the Table primitive (dashboard and
  patients tables inherit; their explicit header classes now use the
  kicker token where they remain).
- Legacy shadow aliases (11.10) and surface aliases (11.11) retained as
  documented aliases — no orphan tokens found; `--radius-sheet` (11.11)
  completes the corner families.

## 9. Outstanding engineering (§25)

- **StatusPatchTracker lifecycle (done):** `release()` frees a completed
  operation's registration (superseded releases are no-ops and never clear
  newer ownership); CalendarPage releases on success and after rollbacks.
  Unit-tested (`size()` returns to 0). Multiple cached representations are
  handled by design (all `range` caches patched/fenced per key); account
  switching unmounts the page tracker with the guard and clears caches via
  the identity fence — verified in the QueryClient test suite (11.12).
- **HTTP-cache:** precise RFC 9111 statement stands (11.11 §8); explicit
  `no-store` remains a hosting-layer option, documented, not implemented.
- **Access-request retention:** 30-day terminal proposal still pending
  operator approval.

## 10. Regression inventory & limitations

Vitest 308 passed, Playwright 39 passed (visual snapshots pass at original
tolerances — token migration is metric-identical by construction: 11px→
kicker 11/14, 15px→section 15/20, 17px→page 17/22, 18px dialog title
unchanged size), lint at baseline, arch OK, precache validation green
(55 entries). Limitations: 200%-root-font table overflow noted in §6;
dark-scheme type tweaks not applicable (light scheme); font subset
precache tradeoff for exotic glyphs offline (§2).

Commits: `113c5b6` (tracker release + font precache), `a7cd7fd`
(typography system), `c945a1f` (report/evidence) + this SHA-recording
commit. Remote CI on PR #9 at `c945a1f`: all three jobs green.
