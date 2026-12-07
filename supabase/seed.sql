-- DentalLife Clinic Management System: Minimal Synthetic Development Seed
-- Never insert real patient records or production credentials.

insert into public.patients (op_number, full_name, age_years, sex, phone, medical_alerts, general_notes)
values
  ('OP-2026-0001', 'Aarav Sharma (Demo)', 34, 'Male', '+919800000001', 'Penicillin allergy', 'Synthetic demo patient'),
  ('OP-2026-0002', 'Meera Nair (Demo)', 29, 'Female', '+919800000002', null, 'Synthetic demo patient')
on conflict (op_number) do nothing;
