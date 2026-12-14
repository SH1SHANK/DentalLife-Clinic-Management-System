# ADR-0003: Private R2 storage with presigned staging→promote lifecycle

## Status
Accepted (inferred from implementation; written 2026-12-15)

## Context
Clinical files are sensitive and can be large. Proxying bytes through
Edge Functions would burn compute and hold connections; public buckets
are unacceptable.

## Decision
Bytes live in a private Cloudflare R2 bucket. The browser uploads
directly to a short-lived presigned staging PUT, the server verifies
(HEAD, size, ETag, magic bytes) and promotes to an opaque permanent
key, and reads use fresh 60-second presigned GETs authorized per
request. PostgreSQL `patient_files` rows own lifecycle state
(reserved → finalized → archived → deletion-pending → deleted);
permanent deletion is admin-only and two-phase.

## Tradeoffs
- Already-issued read URLs stay valid ≤60s after deactivation (bounded,
  documented).
- No object versioning in R2: archives retain bytes; deletion is the
  only disposal path.

## Consequences
No component may persist presigned URLs (SW/localStorage) or construct
object keys from client input.

## Revisit if
Bucket-level retention/versioning requirements emerge from legal review.
