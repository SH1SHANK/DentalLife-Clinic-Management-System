-- Phase 13.6.2 follow-up: raise the patient-file size ceiling from 15 MB
-- to 50 MB (client mirror: MAX_FILE_BYTES; Edge Function zod: fileSize).

alter table public.patient_files drop constraint if exists file_max_size;
alter table public.patient_files
  add constraint file_max_size check (file_size <= 52428800);
