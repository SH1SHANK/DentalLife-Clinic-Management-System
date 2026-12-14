# ADR-0005: Intent-routed search — MiniSearch client index + pg_trgm clinical RPC

## Status
Accepted (implemented 2026-12-15, PR-26)

## Context
Palette and directory search were single-substring server queries:
surname-first typing missed, transliteration variants missed, and a
bare fuzzy score could outrank exact identifiers — a wrong-patient
selection risk, not just a ranking nit.

## Decision
Four stages, separately owned:
1. **Intent routing** — digit-only queries take an identifier path
   (exact/prefix/suffix on OP digits and libphonenumber-normalized
   numbers; never fuzzy). Text goes to the name/clinical path.
2. **Recall** — MiniSearch inverted index over a bounded minimal
   patient dataset (your clinic-scale assumption), with symmetric
   normalization + transliteration folding in `processTerm`, AND
   combination, per-field boosts, and length-scaled fuzzy (0 edits for
   digit tokens and ≤3-char tokens).
3. **Ranking** — lexicographic tiers (exact OP → identifier →
   token-prefix → fuzzy) on unfolded tokens, then score × bounded
   recency multiplier (α 0.3 / 0.6 today, τ 14d); archived demoted
   ×0.5, never hidden.
4. **Clinical text** — server-side pg_trgm + unaccent via the
   `search_clinical_text` invoker RPC (word_similarity is asymmetric:
   query must be the left operand).

Directory search reuses the same classification/tokenization as
token-AND PostgREST patterns. A golden set (16 query→patient pairs,
MRR ≥ 0.9) guards ranking in CI.

## Alternatives considered
Fuse.js (linear position-weighted scan penalizes surname-first),
FlexSearch (tokenizer/fuzzy unpredictability), Metaphone-family
phonetics (English-tuned), hosted search services (PHI surface +
sync burden at this scale). Hand-tuned fold rules validated against
the golden set outperformed generic phonetics for Indian names.

## Consequences
Palette patient results are instant and offline-capable within the
loaded index; the index is rebuilt per session (no PHI persistence).
Past ~50k patients, move patient recall server-side (pg_trgm) and
keep recents client-side.

## Revisit if
Patient count or name-script diversity outgrows the fold rules —
the golden set is the trigger metric, not anecdotes.
