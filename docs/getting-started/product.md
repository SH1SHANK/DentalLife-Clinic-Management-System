# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **The doctor (owner-operator):** the primary user and the clinic's only `super_admin`; manages patient medical records, scheduling, team access, and clinic settings herself.
- **Clinic staff (front desk, dentists, assistants):** reach the app through a staff account that must be requested and approved; they work with patients and the calendar under role gates.
- **Hierarchical roles:** `super_admin`, `admin`, `staff`. Only the doctor's account (`cloud.dentallife@gmail.com`) may hold `super_admin`/`admin`; role, status, and email are enforced server-side.

## Product Purpose

An internal practice-management tool for one dental clinic: patients' medical records (including photos and documents), appointments and calendar, and control over who on the team can access them. Success means the doctor and staff can get through a day of patient care quickly, with records that are complete and trustworthy.

## Positioning

A single-practice, owner-operated clinic tool, not a generic multi-tenant SaaS. Its value is fit to this one practice's workflow — patient record depth, calendar with optional Google Calendar invitations, and a locked-down account approval model — which a neighboring generic product could not truthfully claim.

## Operating Context

Used inside a dental clinic during daily patient care and record management: at the front desk and chairside, in a desktop browser. When connection is configured, appointment invitations are sent through the clinic's Google Calendar account (one-way, best-effort).

## Capabilities and Constraints

- Patient records: demographics, contact details, medical/history notes, and photo/document attachments.
- Appointments and calendar views.
- One-way Google Calendar invitations from a fixed clinic connection (no sync polling, no connection table).
- Team management: staff request access, the doctor approves or rejects requests, and accounts can be activated or deactivated.
- User profiles with avatars.
- Stack: React 19 + TypeScript + Vite, Tailwind CSS with Radix-based primitives, Supabase (Postgres, RLS, Deno Edge Functions), and Cloudflare R2 for private clinical files.
- Single clinic: one practice, no tenant switching or per-location settings.
- Authorization is enforced server-side through RLS and triggers, not only in the UI.
- Privacy stance (confirmed): no formal regulatory standard (HIPAA, DPDP, or similar) is claimed. Handle patient data conservatively, but do not claim compliance in UI copy or marketing.

## Brand Commitments

- Name: DentalLife.

## Evidence on Hand

- No testimonials, press, customer logos, benchmarks, or marketing claims exist; future work must not invent them.
- Real patient/clinical data is not available for design work; use clearly fictional sample data in demos, screenshots, and empty-state examples.

## Product Principles

- Keep daily patient record management fast, clear, and reliable for clinic staff.
- Prioritize operational clarity over marketing flair; this is an Operate surface, not a showcase.
- Least privilege: access is requested, approved, and revocable; never weaken the role model for convenience.
- Never overstate privacy or compliance; be conservative with patient data and honest in copy.
- Stay a single-practice tool; resist features that assume multi-tenant SaaS.

## Accessibility & Inclusion

- Follow standard web accessibility and usability best practices; no product-specific accessibility requirement has been established.
