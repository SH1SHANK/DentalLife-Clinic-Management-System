# Clinical files

## Purpose

Photos, radiographs, and documents attached to the patient record —
stored privately, reachable only through per-request authorization, and
never exposed as public URLs.

## User workflow

- **Add** from Edit patient: staged uploads are picked locally first,
  then uploaded on save (progress + cancel per file). Files can be
  added three ways — camera capture (`capture="environment"`), photo
  gallery, or the file picker — and dropped onto the section;
  in-dialog pickers (Edit patient, New Visit) expose the same three
  sources. Images are processed locally before staging: downscaled,
  re-encoded to JPEG with EXIF metadata stripped (phone GPS
  coordinates never leave the device), with a thumbnail derived from
  the same bitmap. Each staged image gets a local thumbnail preview
  (list rows show a ≤320px thumbnail), so the pick → stage → save flow
  never waits on the network to show what was picked.
- **View** in the record's Photos & documents section: search/filter/sort,
  image preview with zoom, PDF preview in a sandboxed frame, download,
  ZIP download of finalized files.
- **Archive** a file from its row actions; permanent deletion is
  admin-only and two-step (pending marker → confirmed R2 delete).

## System behaviour

```mermaid
sequenceDiagram
  participant UI as Edit patient
  participant Edge as patient-files-r2
  participant R2 as Cloudflare R2
  participant DB as patient_files
  UI->>Edge: reserve upload (member JWT)
  Edge-->>UI: presigned PUT (staging/, 300s)
  UI->>R2: PUT bytes directly
  UI->>Edge: complete (patient save)
  Edge->>R2: HEAD + size/ETag/magic-byte checks
  Edge->>DB: promote to opaque key, mark finalized
  UI->>Edge: preview request
  Edge-->>UI: presigned GET (60s, authorized fresh each time)
```

Bytes never transit the app server. The staging URL cannot write the
permanent key; promotion is server-side only. Metadata lifecycle
(reserved → finalized → archived → deletion-pending → deleted) lives in
PostgreSQL; orphaned staging objects expire by bucket lifecycle.

Uploads carry a SHA-256 checksum: the browser computes the digest of
the processed blob, sends it as the `x-amz-checksum-sha256` header on
the presigned PUT and as `sha256` metadata on completion, so a
corrupted or truncated transfer fails verification instead of silently
promoting damaged bytes. Promotion still re-checks size, ETag, and
magic bytes server-side.

Storage lifecycle is actively swept: an hourly `pg_cron` job
(`dentallife-patient-file-reserved-sweep`, migration
`20261215130000_patient_file_reserved_sweep`) deletes `reserved`
metadata older than 24 hours — rows whose presigned PUT never
completed — so interrupted uploads stop appearing as resumable;
finalized, archived, and deletion-pending rows are never touched.
Administration can see the sweep's last run and status via the
admin-only `file_cleanup_status()` RPC (migration
`20261215131000_file_cleanup_status`). There is no application-managed
backup of files: R2 objects are covered only by the bucket's own
lifecycle rules (see [ADR-0006](../decisions/0006-remove-custom-backup.md)).

## Permissions & privacy

Active staff with record access only. Deactivation blocks new presigned
URLs immediately; already-issued URLs expire within 60s (reads) — the
documented residual window. Filenames are never trusted (object keys are
server-generated); content types are verified at promotion. Previews are
never cached by the service worker and carry `referrerPolicy="no-referrer"`.

## Failure handling

Interrupted uploads stay staged and retryable; duplicate completion is
idempotent; failed promotion leaves the file staged with a retry action.
Preview failures show inline recovery ("Could not open the file" + retry),
never a broken page. ZIP export needs network by construction (presigned
per file) — its JSZip chunk is deliberately excluded from the PWA precache.

## Implementation references

- UI: `src/features/patient-files/` (sections, rows, preview dialog)
- API/hooks: `src/features/patient-files/api/patient-files.ts` (lazy JSZip)
- Edge: `patient-files-r2` + `_shared/r2.ts`; RPC `patient_file_action`
- Avatar uploads reuse the same envelope from Profile.
