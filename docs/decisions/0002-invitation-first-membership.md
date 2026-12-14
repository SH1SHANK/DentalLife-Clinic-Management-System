# ADR-0002: Invitation-first membership with manual distribution

## Status
Accepted (owner-verified in production, 2026-12-15)

## Context
Public signups must exist so invitees can create Auth identities, yet an
Auth account alone must grant nothing. Earlier flows conflated approval,
invitation, and membership, and a server-side email provider added cost,
secrets, and delivery-state fiction with no clinical benefit.

## Decision
`clinic_invitations` is the durable record. Tokens are 256-bit,
SHA-256-hashed at rest, email-bound, single-use, expiring, and
rotatable; status is derived, never stored. `accept_clinic_invitation`
is the **only** provisioning path (verified-email match, one
transaction). Distribution is manual — administrators share links from
the app UI; no email provider exists and none is claimed. Legacy direct
provisioning (`authorize_staff`, native-invite pages, `manage-staff`
actions) was retired and the RPC dropped (`20261214180250`).

## Tradeoffs
- Manual sharing puts delivery in human hands (a lost link means
  regenerate — one click, audited).
- Hash-only storage means a lost plaintext link cannot be recovered,
  only rotated — deliberate.

## Consequences
Access-request approval issues an invitation; it never provisions.
Super Admin is never invitable; exactly one exists by unique index.

## Revisit if
The clinic's onboarding volume ever makes manual sharing the bottleneck
— any provider must preserve hash-only storage and derived status.
