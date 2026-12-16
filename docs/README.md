# Documentation index

Start at the [root README](../README.md) for the five-minute tour. This
index is the full map.

## Getting started

- [Index](getting-started/index.md) — paths by task
- [Local development](getting-started/local-development.md) — toolchain, local stack, first-admin bootstrap
- [Environment variables](getting-started/environment.md) — every variable, public vs secret
- [Product brief](getting-started/product.md) — users, purpose, principles
- [Troubleshooting](getting-started/troubleshooting.md) — symptom-first fixes

## Architecture

- [Architecture](ARCHITECTURE.md) — layers, boundaries, data flow, state ownership
- [Database](DATABASE.md) — schema contract, invariants, invitation lifecycle
- [Security model](SECURITY.md) — trust boundaries, threat model, recovery, observability

## Features

- [Patients](features/patients.md) · [Visits & treatments](features/visits-treatments.md) ·
  [Appointments](features/appointments.md) · [Clinical files](features/clinical-files.md) ·
  [Team & access](features/team-and-access.md) · [Search](features/search.md) ·
  [Settings & PWA](features/settings-pwa.md) · [Onboarding](features/onboarding.md)

## Reference

- [RPC functions](reference/rpc-functions.md) — intent-layer catalogue
- [Permissions](reference/permissions.md) — capability matrix
- [Edge Functions](EDGE_FUNCTIONS.md) — endpoints, auth, R2, deployment
- [Google Calendar](GOOGLE_CALENDAR.md) — fixed connection, token rotation

## Development

- [Coding conventions](development/coding-conventions.md)
- [Testing](development/testing.md)
- [Adding a feature](development/adding-a-feature.md)
- [Migrations](development/migrations.md)
- [UI development](development/ui-development.md) · [Design system](../DESIGN.md)

## Operations

- [Changelog](../CHANGELOG.md) — user-facing changes by release (current: v1.7.0; see GitHub Releases for later versions)
- [Release procedure](RELEASE_PROCEDURE.md) — deploy order, rollback, current state
- [Maintenance](operations/maintenance.md) — lightweight cadence
- [Incident response](operations/incident-response.md)
- [Production readiness register](PRODUCTION_READINESS.md) — findings history and open decisions

## Decisions

- [ADR index](decisions/index.md) — why the system is shaped the way it is
- [Archive](archive/) — superseded audits and design history (history, not guidance)
