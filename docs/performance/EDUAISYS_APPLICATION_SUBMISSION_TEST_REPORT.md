# EduAISys — Application Submission Test & Benchmark Report

## 1. TypeScript Compilation Checks

- **Backend** (`Set-Location apps/backend; .\node_modules\.bin\tsc.cmd --noEmit`): **Passed** (exit code `0`)
- **Web App** (`Set-Location apps/web_app; .\node_modules\.bin\tsc.cmd --noEmit`): **Passed** (exit code `0`)
- **Mobile App** (`Set-Location apps/mobile_app; .\node_modules\.bin\tsc.cmd --noEmit`): **Passed** (exit code `0`)

## 2. Automated Backend Unit / Integration / Security Tests

### A. `admission-submission-performance.spec.ts` (Mocked Prisma, Storage & Supabase)

Command: `Set-Location apps/backend; .\node_modules\.bin\ts-node.cmd src/modules/admission-management/tests/admission-submission-performance.spec.ts`

- **Test 1**: `uploadDocument` uses lightweight context (`findSubmissionContextById`), parallelizes lookups, and executes old-file storage cleanup non-blockingly — **PASSED**
- **Test 2**: Cross-organization `document_type_id` upload is rejected with `ApplicationForbiddenError` — **PASSED**
- **Test 3**: `updateStatus` to `submitted` enforces mandatory document completeness (blocks when Transfer Certificate is missing) — **PASSED**
- **Test 4**: Unauthorized parent user is blocked with `ApplicationForbiddenError` — **PASSED**
- **Test 5**: Valid submission transitions status to `submitted` and syncs lead stage in parallel — **PASSED**
- **Test 6**: Storage failure prevents DB document insert; DB failure triggers compensating `StorageService.deleteFile` cleanup — **PASSED**
- **Test 7**: `checkIdempotency` releases lock on `5xx` for safe retry, caches & replays `2xx` (`COMPLETED`), and returns `409` for active `PROCESSING` — **PASSED**
- **Benchmark (Simulated 4-doc remote Supabase latency)**:
  - Baseline (sequential): `2300 ms`
  - Optimized (bounded concurrency = 3 + lightweight context + non-blocking cleanup/payment): `844 ms`

### B. `admission-document-verification.spec.ts` (Mocked Repositories & `$transaction`)

Command: `Set-Location apps/backend; .\node_modules\.bin\ts-node.cmd src/modules/admission-management/tests/admission-document-verification.spec.ts`

- **All 4 tests PASSED** (exit code `0`).

### C. `admission-mock-payment-gate.spec.ts` (In-Memory/Mocked DB Stubs)

Command: `Set-Location apps/backend; .\node_modules\.bin\ts-node.cmd src/modules/admission-management/tests/admission-mock-payment-gate.spec.ts`

- **All 7 end-to-end suites PASSED** (exit code `0`).

## 3. Remaining Staging Requirements

- Live database `EXPLAIN ANALYZE`, live Supabase Storage upload timings, and live P50/P95/P99 latency verification against Render + Netlify + Supabase (`aws-0-ap-northeast-1.pooler.supabase.com:6543`) must be executed in staging where network access to Supabase is available.
