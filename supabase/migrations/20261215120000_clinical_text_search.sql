-- Clinical text search for the command palette (search refactor §11).
--
-- pg_trgm + unaccent over visit diagnoses/complaints and treatment
-- fields, exposed through a single SECURITY INVOKER RPC so the usual
-- RLS on visits/treatments/patients applies unchanged. The expression
-- indexes run on an immutable unaccent wrapper so accented Latin text
-- matches unaccented queries (and vice versa) through the GIN index.
-- Identifier queries never reach this RPC — the client routes digits
-- to the exact OP/phone path.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

create function public.immutable_unaccent(p_text text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select extensions.unaccent($1);
$$;

revoke all on function public.immutable_unaccent(text) from public;
grant execute on function public.immutable_unaccent(text) to anon, authenticated, service_role;

create index if not exists visits_diagnosis_trgm_idx
  on public.visits using gin (public.immutable_unaccent(coalesce(diagnosis, '')) extensions.gin_trgm_ops);
create index if not exists visits_chief_complaint_trgm_idx
  on public.visits using gin (public.immutable_unaccent(coalesce(chief_complaint, '')) extensions.gin_trgm_ops);
create index if not exists treatments_type_trgm_idx
  on public.treatments using gin (public.immutable_unaccent(coalesce(treatment_type, '')) extensions.gin_trgm_ops);
create index if not exists treatments_description_trgm_idx
  on public.treatments using gin (public.immutable_unaccent(coalesce(description, '')) extensions.gin_trgm_ops);

create function public.search_clinical_text(p_query text)
returns table (
  patient_id uuid,
  patient_name text,
  op_number text,
  snippet text,
  source text,
  score double precision
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_query text := public.immutable_unaccent(btrim(coalesce(p_query, '')));
begin
  if char_length(v_query) < 3 then
    return;
  end if;
  perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);

  return query
  with hits as (
    select v.patient_id, left(v.diagnosis, 120) as snip, 'Diagnosis'::text as src,
           extensions.word_similarity(v_query, public.immutable_unaccent(v.diagnosis)) as sim
    from public.visits v
    where v.diagnosis is not null
      and v_query OPERATOR(extensions.<% ) public.immutable_unaccent(v.diagnosis)
    union all
    select v.patient_id, left(v.chief_complaint, 120), 'Chief complaint',
           extensions.word_similarity(v_query, public.immutable_unaccent(v.chief_complaint))
    from public.visits v
    where v.chief_complaint is not null
      and v_query OPERATOR(extensions.<% ) public.immutable_unaccent(v.chief_complaint)
    union all
    select t.patient_id, left(t.treatment_type, 120), 'Treatment',
           extensions.word_similarity(v_query, public.immutable_unaccent(t.treatment_type))
    from public.treatments t
    where t.treatment_type is not null
      and v_query OPERATOR(extensions.<% ) public.immutable_unaccent(t.treatment_type)
    union all
    select t.patient_id, left(t.description, 120), 'Treatment',
           extensions.word_similarity(v_query, public.immutable_unaccent(t.description))
    from public.treatments t
    where t.description is not null
      and v_query OPERATOR(extensions.<% ) public.immutable_unaccent(t.description)
  )
  select h.patient_id, p.full_name, p.op_number, h.snip, h.src, h.sim::double precision
  from hits h
  join public.patients p on p.id = h.patient_id
  order by h.sim desc
  limit 8;
end;
$$;

revoke all on function public.search_clinical_text(text) from public;
grant execute on function public.search_clinical_text(text) to authenticated;
