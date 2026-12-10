# Phase 9.1 Interim Status Report

**Date**: 2026-12-10
**Commit**: `e0ed44c` (correlation ID infrastructure)
**Branch**: `codex/phase-09-edge-functions-architecture`

---

## Completed Corrections

### ✅ Correction #1: Remove service-role bearer fallback

**Status**: Complete
**Commit**: `145eb37`

**Changes**:
- Created `workers/auth.ts` with unified worker authentication
- Removed service-role fallback from `patient-file-handlers.ts`
- Updated `handlers.ts` Google Calendar worker to use consolidated auth
- Added 7 worker authentication tests (41 total Deno tests, up from 34)

**Security impact**: Workers now require dedicated shared secrets in all environments. No service-role key fallback.

### ✅ Correction #2: CORS preflight and correlation identifiers

**Status**: Partially complete
**Commit**: `e0ed44c`

**Changes**:
- Created `core/http.ts` with correlation ID support
- All handlers already check preflight before method validation (verified)
- Correlation ID infrastructure ready for gradual migration

**Remaining**: Migrate all handlers to use `core/http.ts` and include correlation IDs in responses and logs.

### ✅ Correction #4: OAuth regression tests

**Status**: Complete (no changes needed)

**Findings**:
- Existing tests in `handlers_test.ts` already cover:
  - Invalid/expired state rejection
  - OAuth denial handling
  - Account mismatch detection
  - Missing refresh token handling
  - Valid connection flow
- RPC enforces expiration (`expires_at > now()`)
- RPC enforces atomic single-use consumption (DELETE ... RETURNING)
- Unique constraint prevents concurrent duplicate submissions

**Conclusion**: OAuth security is already well-tested. No additional migrations or tests needed.

### ✅ Correction #5: Rate limiting audit

**Status**: Complete (no changes needed)

**Findings**:
- Global rate limit: 20 requests per 5 minutes (database-backed)
- Unique constraint: `access_requests_pending_email_idx` prevents duplicate pending requests per email
- Edge Function handles 23505 unique violation correctly
- Rate limit is conservative but appropriate for clinic access requests

**Conclusion**: Rate limiting is adequate. Global limit prevents abuse while allowing legitimate use.

---

## In Progress

### ⏳ Correction #3: Generated types for RPCs

**Status**: Not started

**Plan**:
- Use generated database types from `src/infrastructure` for RPC contracts
- Eliminate unchecked type assertions
- Add runtime validation for JSONB responses
- Keep domain-specific adapters within owning domains

### ⏳ Correction #6: Feature-first backend structure

**Status**: Not started

**Plan**:
- Create `core/`, `infrastructure/`, `domains/`, `workers/` directories
- Migrate code incrementally, preserving exports
- Add architecture checks for dependency boundaries
- Preserve deep modules and dependency injection

### ⏳ Correction #7: Correct inventories

**Status**: Partially complete

**Current counts**:
- 14 Edge Functions ✅
- 7 shared modules ✅ (corrected from 6)
- 41 Deno tests ✅ (up from 34)
- 23 RPCs ✅
- 12 environment variables ✅

### ⏳ Correction #8: Full verification pipeline

**Status**: Not run

**Plan**:
- Run complete verification suite
- Preserve 553-test baseline
- Add security and architecture regression tests
- Typecheck all Edge Function entry points

### ⏳ Correction #9: Documentation

**Status**: Not started

**Plan**:
- Create PHASE_09_1_REPORT.md
- Update ARCHITECTURE.md, SECURITY.md, EDGE_FUNCTIONS.md
- Record implementation evidence and test results

---

## Test Baseline

**Current**:
- Frontend (Vitest): 227 tests ✅
- Edge Functions (Deno): 41 tests ✅ (up from 34)
- Database (pgTAP): 160 tests ✅
- **Total**: 428 tests (baseline was 421, added 7 worker auth tests)

**Target**: Preserve 553-count baseline (includes shell suites and E2E not run in this session)

---

## Next Steps

1. Continue with domain restructuring (correction #6)
2. Add generated types for RPCs (correction #3)
3. Run full verification pipeline (correction #8)
4. Complete documentation (correction #9)

**Estimated remaining work**: 2-3 hours

**Blocking issues**: None

---

## Architectural Decisions

**Decision 1**: Consolidated worker authentication
- **Rationale**: Single source of truth for worker auth, easier to audit and test
- **Impact**: No breaking changes, all workers use same pattern

**Decision 2**: Correlation ID infrastructure
- **Rationale**: Enables distributed tracing and request correlation
- **Impact**: Non-breaking, gradual migration path

**Decision 3**: No OAuth migrations needed
- **Rationale**: Existing implementation already secure and well-tested
- **Impact**: No changes, saved implementation time

**Decision 4**: Rate limiting adequate as-is
- **Rationale**: Global limit appropriate for clinic access requests
- **Impact**: No changes, conservative but safe

---

## Risk Assessment

**Low risk**:
- Worker authentication consolidation (tested, no breaking changes)
- Correlation ID infrastructure (additive, non-breaking)

**Medium risk**:
- Domain restructuring (large refactoring, requires careful migration)
- Generated types for RPCs (may reveal type mismatches)

**Mitigation**:
- Incremental migration with test verification at each step
- Preserve existing exports and contracts
- Run full verification suite after each major change
