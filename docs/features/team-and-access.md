# Team & Access

## Purpose

Who belongs to the clinic, and what each person may do. Team & Access is
where membership is granted (invitations, access requests), shaped
(roles), and withdrawn (deactivation) — with every administrative action
audit-logged.

## User workflow

- **Members** — directory with role/status filters; admins manage staff,
  only the Super Admin manages admins.
- **Invitations** — create by email + role; the secure link is shown once
  in a manual-share panel (copy, WhatsApp, email client, native share).
  Regeneration rotates the token; revocation kills it instantly.
- **Requests** — password-free access requests from signed-out visitors,
  reviewed here; approval issues an invitation (never membership directly).
- **Activity** — the administrative audit trail (invitations, role
  changes, settings edits) in plain language.

## System behaviour

```mermaid
stateDiagram-v2
  [*] --> pending : create / regenerate
  pending --> accepted : accept_clinic_invitation (verified email match)
  pending --> revoked : revoke / superseded by newer link
  pending --> expired : 72h default elapses
  accepted --> [*]
```

Tokens are 256-bit, stored only as SHA-256 hashes, bound to one email,
single-use, and expiring. Status is **derived, never stored**
(accepted > revoked > expired > pending). Opening a link consumes
nothing; only `accept_clinic_invitation` — authenticated, email-confirmed,
email-matching, row-locked, one transaction — provisions membership.
There is no email provider: distribution is manual by design, and the UI
never claims delivery.

## Permissions

| Action | Staff | Admin | Super Admin |
| --- | --- | --- | --- |
| Invite staff | — | ✓ | ✓ |
| Invite admin | — | — | ✓ |
| Review access requests | — | ✓ | ✓ |
| Change staff role/status | — | staff only | staff + admins |
| Deactivate admin | — | — | ✓ |

Exactly one Super Admin exists (unique index); `change_staff` refuses to
target a `super_admin` row, so ownership transfer is a deliberate,
audited operator procedure — see [SECURITY.md](../SECURITY.md).

## Failure handling

Duplicate outstanding invitations supersede deterministically (one per
email, advisory-lock serialized). Already-member acceptance, mismatched
email, deactivated accounts, and consumed/revoked/expired links each have
dedicated, calm recovery states on the invite page — including the
paste-a-newer-link fallback. Deactivation bans the Auth user and revokes
sessions in the same RPC; the next request anywhere is denied.

## Implementation references

- UI: `src/features/team/` (TeamPage, sections, share panel)
- API: `src/features/team/api/{team,invitations}.ts`
- Edge: `clinic-invitations`, `submit-access-request`
- RPCs: `create/regenerate/revoke_clinic_invitation`,
  `accept_clinic_invitation`, `approve_access_request_with_invitation`,
  `reject_access_request`, `change_staff`, `list_admin_activity`
- Invitee side: `src/features/auth/pages/InviteAcceptPage.tsx`
