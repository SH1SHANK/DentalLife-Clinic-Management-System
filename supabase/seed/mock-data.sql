-- DentalLife mock dataset — Chennai / Tamil Nadu practice
-- Scope: local development and demos only. Never run this against a clinic's live data.
--
-- Marker contract (read docs/MOCK_DATA.md before deleting anything):
--   * patient emails end with @example.com
--   * patient OP numbers are 2026-0501 .. 2026-0512
--   * patient ids are fixed a1111111-1111-4111-8111-1111111111XX
--   * access-request emails end with @example.com
--
-- Every insert is guarded by NOT EXISTS, so re-running this file is safe.
-- Run with Supabase MCP execute_sql, or psql against the project database.

-- ---------------------------------------------------------------------------
-- Patients (12)
-- ---------------------------------------------------------------------------
insert into public.patients (id, op_number, full_name, age_years, sex, phone, phone_secondary, email, address, blood_group, medical_alerts, general_notes, created_at, updated_at)
select v.id, v.op_number, v.full_name, v.age_years, v.sex, v.phone, v.phone_secondary, v.email, v.address, v.blood_group, v.medical_alerts, v.general_notes, now() - v.age_interval, now() - v.age_interval
from (values
  ('a1111111-1111-4111-8111-111111111101'::uuid, '2026-0501', 'Lakshmi Srinivasan', 58::smallint, 'Female', '+91 98400 12345', null, 'lakshmi.srinivasan@example.com', '18, Kutchery Road, Mylapore, Chennai 600004', 'O+', 'Type 2 diabetes — on metformin', 'Tamil-speaking; prefers morning appointments', interval '2 hours'),
  ('a1111111-1111-4111-8111-111111111102'::uuid, '2026-0502', 'Arjun Venkatesh', 34::smallint, 'Male', '+91 98840 22110', null, 'arjun.venkatesh@example.com', '5, 100 Feet Road, Velachery, Chennai 600042', 'B+', 'Penicillin allergy', 'Software engineer; can only come after 6 PM', interval '1 day'),
  ('a1111111-1111-4111-8111-111111111103'::uuid, '2026-0503', 'Meenakshi Sundaram', 67::smallint, 'Female', '+91 94440 33221', '+91 44 2434 5566', 'meenakshi.sundaram@example.com', '32, Venkatnarayana Road, T. Nagar, Chennai 600017', 'A+', 'Hypertension — on telmisartan', 'Retired bank officer; walks in with daughter', interval '2 days'),
  ('a1111111-1111-4111-8111-111111111104'::uuid, '2026-0504', 'Sana Fathima', 9::smallint, 'Female', '+91 98410 44556', null, 'sana.fathima@example.com', '7, Big Street, Triplicane, Chennai 600005', null, 'Guardian: Ayesha Fathima (mother)', 'First dental visit — anxious; explain in Tamil', interval '3 days'),
  ('a1111111-1111-4111-8111-111111111105'::uuid, '2026-0505', 'Ravi Kumar', 45::smallint, 'Male', '+91 97890 55667', null, 'ravi.kumar@example.com', '23, GST Road, West Tambaram, Chennai 600045', 'AB+', 'Heavy smoker — cessation counselling given', 'Auto driver; prefers walk-in after 6 PM', interval '4 days'),
  ('a1111111-1111-4111-8111-111111111106'::uuid, '2026-0506', 'Divya Bharathi', 28::smallint, 'Female', '+91 98400 66778', null, 'divya.bharathi@example.com', '14, 2nd Avenue, Anna Nagar, Chennai 600040', 'O-', null, 'School teacher; school holidays only', interval '5 days'),
  ('a1111111-1111-4111-8111-111111111107'::uuid, '2026-0507', 'Senthil Nathan', 61::smallint, 'Male', '+91 99400 77889', null, 'senthil.nathan@example.com', '40, Mount Poonamallee Road, Porur, Chennai 600116', 'B-', 'Blood thinner (warfarin) — check INR before extraction', 'Referred by Dr. Ramesh, Porur', interval '6 days'),
  ('a1111111-1111-4111-8111-111111111108'::uuid, '2026-0508', 'Nithya Krishnan', 24::smallint, 'Female', '+91 98410 88990', null, 'nithya.krishnan@example.com', '3, Elliot Beach Road, Besant Nagar, Chennai 600090', 'A-', 'Latex sensitivity', 'IT professional; asks for evening appointments', interval '8 days'),
  ('a1111111-1111-4111-8111-111111111109'::uuid, '2026-0509', 'Mohamed Irfan', 38::smallint, 'Male', '+91 98840 99001', null, 'mohamed.irfan@example.com', '11, Quaid-e-Millath Road, Chepauk, Chennai 600005', 'O+', 'Asthma — carries inhaler', 'Tamil and Urdu speaking', interval '12 days'),
  ('a1111111-1111-4111-8111-111111111110'::uuid, '2026-0510', 'Kamala Devi', 70::smallint, 'Female', '+91 94440 00112', null, 'kamala.devi@example.com', '9, Station Road, Chromepet, Chennai 600044', 'AB-', 'Pacemaker — avoid electrosurgery', 'Wheelchair access needed; Tamil-speaking', interval '20 days'),
  ('a1111111-1111-4111-8111-111111111111'::uuid, '2026-0511', 'Vignesh Anand', 31::smallint, 'Male', '+91 90030 11223', null, 'vignesh.anand@example.com', '21, Sterling Road, Nungambakkam, Chennai 600034', 'A+', null, 'Gym trainer; prefers early mornings', interval '26 days'),
  ('a1111111-1111-4111-8111-111111111112'::uuid, '2026-0512', 'Revathi Ramesh', 49::smallint, 'Female', '+91 98400 22334', null, 'revathi.ramesh@example.com', '6, Sardar Patel Road, Guindy, Chennai 600032', 'O+', 'Hypothyroidism — on thyronorm', 'School principal; busy during exam weeks', interval '40 days')
) as v(id, op_number, full_name, age_years, sex, phone, phone_secondary, email, address, blood_group, medical_alerts, general_notes, age_interval)
where not exists (select 1 from public.patients p where p.op_number = v.op_number);

-- ---------------------------------------------------------------------------
-- Appointments (10 today, 6 over the next week; statuses derived from now())
-- ---------------------------------------------------------------------------
with base as (
  select ((now() at time zone 'Asia/Kolkata')::date) as d
), slots(patient_id, day_offset, start_t, end_t, reason, forced_status) as (
  values
   ('a1111111-1111-4111-8111-111111111101'::uuid, 0, time '09:00', time '09:45', 'Scaling and polishing', null),
   ('a1111111-1111-4111-8111-111111111102'::uuid, 0, time '09:45', time '10:30', 'Composite filling 46', null),
   ('a1111111-1111-4111-8111-111111111103'::uuid, 0, time '10:30', time '11:15', 'Crown cementation 26', null),
   ('a1111111-1111-4111-8111-111111111104'::uuid, 0, time '11:15', time '12:00', 'First visit — examination', 'no_show'),
   ('a1111111-1111-4111-8111-111111111105'::uuid, 0, time '12:00', time '12:45', 'Extraction 38 review', 'cancelled'),
   ('a1111111-1111-4111-8111-111111111106'::uuid, 0, time '12:45', time '13:30', 'Sensitivity upper left', null),
   ('a1111111-1111-4111-8111-111111111107'::uuid, 0, time '14:00', time '14:45', 'Bridge preparation 34-36', null),
   ('a1111111-1111-4111-8111-111111111108'::uuid, 0, time '15:30', time '16:15', 'Whitening consultation', null),
   ('a1111111-1111-4111-8111-111111111109'::uuid, 0, time '17:00', time '17:45', 'Tooth pain — lower right', null),
   ('a1111111-1111-4111-8111-111111111111'::uuid, 0, time '18:30', time '19:15', 'RCT second sitting 47', null),
   ('a1111111-1111-4111-8111-111111111110'::uuid, 1, time '10:00', time '10:45', 'Denture adjustment', null),
   ('a1111111-1111-4111-8111-111111111112'::uuid, 2, time '11:30', time '12:15', 'Follow-up: crown review', null),
   ('a1111111-1111-4111-8111-111111111101'::uuid, 3, time '09:30', time '10:15', 'RCT review 36', null),
   ('a1111111-1111-4111-8111-111111111102'::uuid, 4, time '16:00', time '16:45', 'Orthodontic consult', null),
   ('a1111111-1111-4111-8111-111111111108'::uuid, 5, time '12:30', time '13:15', 'Follow-up: whitening', null),
   ('a1111111-1111-4111-8111-111111111105'::uuid, 6, time '17:30', time '18:15', 'Extraction 46 — healing check', null)
)
insert into public.appointments (patient_id, start_at, end_at, status, reason, created_at, updated_at)
select s.patient_id,
  ((b.d + s.day_offset + s.start_t) at time zone 'Asia/Kolkata'),
  ((b.d + s.day_offset + s.end_t) at time zone 'Asia/Kolkata'),
  coalesce(s.forced_status, case when ((b.d + s.day_offset + s.end_t) at time zone 'Asia/Kolkata') < now() then 'completed' else 'scheduled' end),
  s.reason, now(), now()
from slots s cross join base b
where not exists (
  select 1 from public.appointments a
  where a.patient_id = s.patient_id
    and a.start_at = ((b.d + s.day_offset + s.start_t) at time zone 'Asia/Kolkata')
);

-- ---------------------------------------------------------------------------
-- Visits (4, attached to the most recent completed appointment when present)
-- ---------------------------------------------------------------------------
insert into public.visits (patient_id, appointment_id, visited_at, chief_complaint, clinical_findings, diagnosis, clinical_notes, procedures_performed)
select v.patient_id, a.id, coalesce(a.start_at, now() - interval '1 day'), v.cc, v.cf, v.dx, v.notes, v.proc
from (values
  ('a1111111-1111-4111-8111-111111111101'::uuid, 'Bleeding gums while brushing', 'Generalised calculus; pockets 3-4 mm', 'Chronic generalised gingivitis', 'Ultrasonic scaling done; oral hygiene explained in Tamil.', 'Scaling and polishing'),
  ('a1111111-1111-4111-8111-111111111102'::uuid, 'Food lodgement, lower right', 'Occlusal caries 46', 'Dental caries 46', 'Composite restoration placed; occlusion checked with articulating paper.', 'Composite filling'),
  ('a1111111-1111-4111-8111-111111111103'::uuid, 'Crown feels rough on the tongue side', 'Margins smooth; occlusion even', 'Crown review 26', 'Margins polished; reviewed in two weeks.', 'Crown polishing'),
  ('a1111111-1111-4111-8111-111111111106'::uuid, 'Sharp pain to cold, upper left', 'Cervical abrasion 24', 'Dentine hypersensitivity', 'Desensitising varnish applied; advised soft brush technique.', 'Desensitising application')
) as v(patient_id, cc, cf, dx, notes, proc)
left join lateral (
  select a2.id, a2.start_at
  from public.appointments a2
  where a2.patient_id = v.patient_id and a2.status = 'completed'
  order by a2.start_at desc
  limit 1
) a on true
where not exists (
  select 1 from public.visits vis where vis.patient_id = v.patient_id
);

-- ---------------------------------------------------------------------------
-- Treatments (6)
-- ---------------------------------------------------------------------------
insert into public.treatments (patient_id, treatment_type, status, treatment_date, notes, completed_at)
select v.patient_id, v.treatment_type, v.status, current_date - v.days_ago, v.notes,
  case when v.status = 'completed' then now() - (v.days_ago || ' days')::interval else null end
from (values
  ('a1111111-1111-4111-8111-111111111101'::uuid, 'RCT', 'in_progress', 7, 'Root canal 36 started; second sitting due.'),
  ('a1111111-1111-4111-8111-111111111103'::uuid, 'Crown', 'in_progress', 14, 'Zirconia crown 26; cementation done, review booked.'),
  ('a1111111-1111-4111-8111-111111111102'::uuid, 'Scaling', 'completed', 3, 'Routine cleaning completed.'),
  ('a1111111-1111-4111-8111-111111111104'::uuid, 'Braces / Aligners', 'planned', 0, 'Awaiting guardian consent before records.'),
  ('a1111111-1111-4111-8111-111111111107'::uuid, 'FPD', 'planned', 0, 'Bridge 34-36 planned after healing review.'),
  ('a1111111-1111-4111-8111-111111111105'::uuid, 'Extraction', 'completed', 2, 'Extraction 38 completed; post-op instructions given.')
) as v(patient_id, treatment_type, status, days_ago, notes)
where not exists (
  select 1 from public.treatments t
  where t.patient_id = v.patient_id and t.treatment_type = v.treatment_type
);

-- ---------------------------------------------------------------------------
-- Pending access requests (3)
-- ---------------------------------------------------------------------------
insert into public.access_requests (full_name, email, designation, status, requested_at)
select v.full_name, v.email, v.designation, 'pending', now() - v.age
from (values
  ('Priya Lakshmi R', 'priya.lakshmi@example.com', 'Front desk', interval '3 hours'),
  ('Karthikeyan S', 'karthikeyan.s@example.com', 'Dental hygienist', interval '1 day'),
  ('Fathima Begum', 'fathima.begum@example.com', 'Sterilisation assistant', interval '2 days')
) as v(full_name, email, designation, age)
where not exists (
  select 1 from public.access_requests r
  where lower(r.email) = lower(v.email) and r.status = 'pending'
);
