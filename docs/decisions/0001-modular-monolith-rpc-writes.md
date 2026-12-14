# ADR-0001: Feature-first modular monolith with RPC-owned writes

## Status
Accepted (inferred from implementation; written 2026-12-15)

## Context
One clinic, a small team, and clinical data where partial writes are
worse than rejected writes. The frontend must stay fast to change without
letting every screen invent its own consistency rules.

## Decision
A feature-first modular monolith (`src/features/*`), with Supabase
restricted to `infrastructure/` and feature `api/` layers (enforced by
`arch:check`). All clinical mutations go through transactional RPCs with
revision checks, operation-id idempotency, row locks, and database
constraints (overlap exclusion, composite patient FKs, unique OP
numbers); RLS + `internal.staff_role()` authorize every read/write.

## Tradeoffs
- RPCs concentrate logic in PostgreSQL: harder to unit-test in isolation,
  invisible to TypeScript until types are regenerated.
- In exchange: invariants hold under concurrent actors, retries, and
  direct API callers — not just well-behaved UI code.

## Consequences
New write paths must be RPCs; direct table grants stay revoked. See
[RPC reference](../reference/rpc-functions.md).

## Revisit if
Write logic outgrows what SQL expresses clearly, or a second client
(e.g. a public booking surface) needs a different contract.
