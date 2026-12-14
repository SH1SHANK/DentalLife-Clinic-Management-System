# Search & command palette

## Purpose

Find the right patient, appointment, command, or clinical note in seconds —
without ever fuzzy-matching an identifier into the wrong record.

## The pipeline

Search is a four-stage pipeline; only stage 2 is "fuzzy":

```mermaid
flowchart TD
  Q["Query"] --> R{"Intent routing"}
  R -->|"digits / hyphens only"| ID["Identifier path<br/>exact · prefix · suffix<br/>OP + phone digits — never fuzzy"]
  R -->|"text (tokens)"| MS["MiniSearch recall<br/>folded · AND · length-scaled fuzzy"]
  ID --> RK["Tiered ranking<br/>+ bounded recency"]
  MS --> RK
  RK --> UI["Palette / directory<br/>highlight · disambiguate · stable selection"]
```

1. **Intent routing** — digit-only queries never fuzzy (clinical safety);
   mixed queries match digit tokens exactly against OP/phone tails.
2. **Normalization** — identical at index and query time: NFKD, lowercase,
   Latin diacritics stripped (Indic combining marks preserved),
   honorifics dropped.
3. **Transliteration folding** (retrieval only) — `ksh→x`, `sh→s`,
   aspirate collapse, `ee→i`, `oo→u`, `au→o`, `o→u`, `aa→a`, `w→v`,
   doubled consonants collapsed. Lakshmi/Laxmi and
   Srinivasan/Sreenivasan/Shrinivasan meet; exact spellings still win
   because ranking tiers compare unfolded tokens.
4. **Ranking** — lexicographic tiers (exact OP → identifier
   prefix/suffix → token-prefix → fuzzy), then score with a bounded
   recency multiplier (α 0.3, 0.6 with an appointment today, τ 14 days).
   Archived patients are demoted and badged, never hidden.
5. **Clinical text** — visits/treatments searched server-side with
   pg_trgm + unaccent (`search_clinical_text` RPC), debounced with abort
   and latest-request-wins.

## Surfaces

- **Command palette** (⌘K / Ctrl+K): today's appointments and recents on
  empty query, then scored patient hits with disambiguating second lines
  (OP · age/sex · phone tail · last visit), clinical hits, appointment
  hits, capability-gated commands. Selection survives list updates;
  ambiguous homonyms require a confirming second activation.
- **Patient directory**: the same classification/tokenization drives
  token-AND PostgREST patterns (surname-first works), with client-side
  tier ranking over each fetched page.
- **Top-bar search** opens the palette; labels are unified everywhere:
  “Search patients, appointments, or commands…”.

## Evaluation

A golden set of query → expected-patient pairs runs in CI
(`patient-search-engine.test.ts`, MRR ≥ 0.9 asserted). Selection telemetry
stores only query length, chosen rank, and time-to-select (never query
text), capped locally per user.

## Implementation references

- Engine: `src/features/patients/api/patient-search-engine.ts`
- Directory patterns: `buildPatientSearchPatterns` in `patient-search.ts`
- Palette: `src/features/patients/components/PatientCommandPalette.tsx`
- Server: migration `20261215120000_clinical_text_search`, pgTAP suite 22
