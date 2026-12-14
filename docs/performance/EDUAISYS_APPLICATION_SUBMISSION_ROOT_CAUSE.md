# EduAISys — Application Submission Performance Root Cause Report

## 1. Technology Stack Verified

- **Backend**: Express `4.22.1`, TypeScript `5.3.2`, Prisma `5.22.0`, Supabase PostgreSQL (`@supabase/supabase-js` `2.39.0`)
- **Web**: React `18.2.0`, Vite, Axios `1.6.0`, TanStack Query `5.101.2`, Redux Toolkit `2.2.1`
- **Mobile**: Expo `~51.0.28`, React Native `0.74.5`, Axios `1.6.8`, TanStack Query `5.28.9`

## 2. Complete End-to-End Submission Flow

Both Web (`ApplicationWizardPage.tsx`) and Mobile (`useSubmitApplication.ts`) use the same canonical backend APIs mounted at `/api/v1/applications`:

1. `POST /v1/applications` (`AdmissionController.create` → `AdmissionService.createApplication`)
2. `POST /v1/applications/:id/documents` (`AdmissionDocumentController.upload` → `AdmissionDocumentService.uploadDocument` → `StorageService.uploadFile`)
3. `PATCH /v1/applications/:id/status` (`AdmissionController.updateStatus` → `AdmissionService.updateStatus`)
4. `POST /v1/applications/:id/payment` (`AdmissionPaymentController.recordPayment` → `AdmissionPaymentService.recordPayment`)

## 3. Root Causes Identified (Phase 1 & Second-Level Review)

1. **Sequential Document Upload Waterfall (Web & Mobile)**:
   - `ApplicationWizardPage.tsx` and `useSubmitApplication.ts` originally uploaded all documents sequentially in a `for` loop (`1` at a time).
2. **Oversized 12-Table Joins (`AdmissionRepository.findById`)**:
   - `uploadDocument`, `updateStatus`, and `recordPayment` each loaded 12+ joined tables unnecessarily.
3. **Sequential DB & Storage Operations**:
   - `uploadDocument` ran `document_types` and `admission_documents` queries sequentially and awaited `StorageService.deleteFile(oldStoragePath)` synchronously before HTTP `201`.
   - `updateStatus` ran `parents` and `document_types` lookups sequentially, then `AdmissionRepository.updateStatus` and `leads.update` sequentially.
   - `createApplication` loaded empty child relations on newly created records.
4. **Idempotency Middleware Cached 4xx/5xx Errors & Stale `PROCESSING` Locks (Second-Level Finding)**:
   - `checkIdempotency` (`apps/backend/src/middlewares/idempotency.middleware.ts`) marked `request_tracking.status = 'COMPLETED'` even for `4xx`/`5xx` error responses and left `PROCESSING` rows orphaned on dropped connections, causing subsequent retries with the same `Idempotency-Key` to replay errors or `409`.
5. **Web/Mobile Parity Gaps (Second-Level Finding)**:
   - Mobile (`useSubmitApplication.ts`, `applications.api.ts`, `documents.api.ts`) lacked `Idempotency-Key` headers, double-submit `useRef` lock, and partial-retry skipping of already-uploaded documents.
   - Web (`ApplicationWizardPage.tsx`) lacked an unmount guard (`isMountedRef`), defensive 10 MB file-size validation, and immediate `uploadedDocs` state sync on partial upload success.

## 4. Before vs. After Measurements (Controlled Simulation)

> Note: Live Supabase PostgreSQL (`aws-0-ap-northeast-1.pooler.supabase.com:6543`) is unreachable from the offline sandbox. Timings below were measured in `admission-submission-performance.spec.ts` using simulated remote DB (`120ms`) and Supabase Storage (`250ms`) roundtrip latencies for a 4-document submission.

| Metric                                   | Before (Baseline)               | After (Optimized)                                  |
| ---------------------------------------- | ------------------------------- | -------------------------------------------------- |
| Total simulated 4-doc submission time    | `2300 ms`                       | `844 ms` (~63% faster)                             |
| Document upload concurrency              | `1` (sequential)                | `3` (bounded `Promise.all` worker pool)            |
| DB joins in upload/status/payment lookup | 12+ relations (`findById`)      | Lightweight `select` (`findSubmissionContextById`) |
| Old storage file cleanup                 | Synchronous (blocking HTTP 201) | Non-blocking post-commit                           |
| Post-submission payment recording        | Blocking before success screen  | Non-blocking post-commit                           |
