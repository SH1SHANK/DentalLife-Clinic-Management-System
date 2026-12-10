create extension if not exists pg_trgm with schema extensions;

-- PostgreSQL can bitmap-OR the four active-directory ILIKE predicates using
-- the same index. The existing filters and sort retain their exact semantics.
create index patients_active_substring_idx on public.patients using gin (
  full_name extensions.gin_trgm_ops,
  op_number extensions.gin_trgm_ops,
  phone extensions.gin_trgm_ops,
  phone_secondary extensions.gin_trgm_ops
) where archived_at is null;
