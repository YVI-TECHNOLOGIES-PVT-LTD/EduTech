# EduAISys — Application Submission Optimization Report

## 1. Files Changed

1. `apps/backend/src/modules/admission-management/repositories/admission.repository.ts`
2. `apps/backend/src/modules/admission-management/services/admission.service.ts`
3. `apps/backend/src/modules/admission-management/services/admission.document.service.ts`
4. `apps/backend/src/modules/admission-management/services/admission.payment.service.ts`
5. `apps/backend/src/middlewares/idempotency.middleware.ts`
6. `apps/web_app/src/modules/admission/pages/ApplicationWizardPage.tsx`
7. `apps/mobile_app/src/api/applications.api.ts`
8. `apps/mobile_app/src/api/documents.api.ts`
9. `apps/mobile_app/src/features/admission/hooks/useSubmitApplication.ts`
10. `apps/backend/src/modules/admission-management/tests/admission-submission-performance.spec.ts`

## 2. Optimizations & Reliability Fixes Implemented

- **Idempotency Middleware Hardening (`idempotency.middleware.ts`)**:
  - Only caches `2xx` responses as `COMPLETED`.
  - Releases (`deletes`) the `request_tracking` lock on `4xx`/`5xx` responses and premature `res.on('close')` disconnects so retries never replay transient errors.
  - Treats `PROCESSING` locks older than 60 seconds (`STALE_PROCESSING_MS`) as expired instead of permanently returning `409`.
- **Lightweight Submission Context Query (`admission.repository.ts`)**:
  - Added `findSubmissionContextById` selecting only essential fields, replacing 12-table `findById` joins in `uploadDocument`, `updateStatus`, and `recordPayment`.
- **Parallelized Queries & Trimmed Joins**:
  - Trimmed empty child `include`s on new `admissions_applications.create` in `AdmissionService.createApplication`.
  - Parallelized `document_types.findFirst` + `admission_documents.findUnique` (`uploadDocument`), `parents.findUnique` + `document_types.findMany` + `leads.update` (`updateStatus`), and `admission_configurations` + `admission_fee_payments` (`recordPayment`).
- **Non-Blocking Post-Commit Cleanup & Instrumentation**:
  - Made `StorageService.deleteFile(oldStoragePath)` non-blocking after DB commit in `uploadDocument` (while preserving synchronous failure propagation and compensating cleanup on DB insert failure).
  - Added `performance.now()` structured stage timing logs without PII.
- **Web & Mobile Parity, Concurrency & Retry Safety**:
  - Enforced `MAX_UPLOAD_CONCURRENCY = 3` in both Web (`ApplicationWizardPage.tsx`) and Mobile (`useSubmitApplication.ts`).
  - Added `Idempotency-Key` headers and synchronous `inFlightRef` / `inFlightSubmitRef` double-submit locks to both Web and Mobile.
  - Both Web (`uploadedDocs` + `selectedFiles`) and Mobile (`uploadedDocsRef`) skip already-uploaded files on partial retry, and Web enforces `MAX_DOC_SIZE_BYTES` (10 MB) and `isMountedRef` unmount safety.
  - Non-blocking optional `recordApplicationPayment` after `status: 'submitted'` is confirmed by the backend.

## 3. Security & Business Logic Preserved

- `ApplicationValidator.validateStatusTransition`, mandatory document completeness (including Transfer Certificate), tenant isolation (`org_id`), parent ownership checks, and cross-organization `document_type_id` rejection remain strictly enforced on the backend.
- Zero database DDL or `schema.prisma` changes were made.
