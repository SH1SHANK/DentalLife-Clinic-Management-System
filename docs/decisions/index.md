# Architecture decisions

Significant decisions, recorded when the rationale matters. ADRs are
never edited after acceptance except to fix typos — reversals get a new
ADR that supersedes the old one.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-modular-monolith-rpc-writes.md) | Feature-first modular monolith; transactional RPC writes | Accepted |
| [0002](0002-invitation-first-membership.md) | Invitation-first membership, manual distribution, hash-only tokens | Accepted (owner-verified) |
| [0003](0003-r2-presigned-lifecycle.md) | Private R2 + presigned staging→promote lifecycle | Accepted |
| [0004](0004-pwa-static-shell.md) | Static-shell-only PWA, prompt updates, precache budget | Accepted |
| [0005](0005-search-architecture.md) | Intent-routed search: MiniSearch index + pg_trgm clinical RPC | Accepted |
| [0006](0006-remove-custom-backup.md) | Remove custom backup infrastructure from scope | Accepted (owner directive) |
| [0007](0007-fixed-google-connection.md) | Fixed Google credential, one-way invitations | Accepted |
| — | Access-request retention | [Open decision](access-request-retention.md) — no automated purge; retention horizons unratified |

Historical phase reports and superseded audits live in
[`../archive/`](../archive/).
