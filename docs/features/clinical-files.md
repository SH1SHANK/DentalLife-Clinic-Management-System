# Clinical files

## Purpose

Photos, radiographs, and documents attached to the patient record —
stored privately, reachable only through per-request authorization, and
never exposed as public URLs.

## User workflow

- **Add** from Edit patient: staged uploads are picked locally first,
  then uploaded on save (progress + cancel per file).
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
