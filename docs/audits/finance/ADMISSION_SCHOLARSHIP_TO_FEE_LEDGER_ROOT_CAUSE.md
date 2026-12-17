# Admission Scholarship to Finance Student Fee Ledger — Root Cause & Integration Report

## 1. Root Cause Identified

- **Database Evidence (Hari madasu, `student_id: c216d7ad-f043-4864-a660-e5c2f49d693a`, `admission_no: ORG001_2027_000582`)**:
  - `admission_decisions`: `decision_status = 'approved'`, `scholarship_percentage = 10` (`APP-2026-DBC0CB60`).
  - `student_fee_assignments`: active (`02dc6dff-eb0a-456d-972f-ece26a8d7bc7`).
  - `student_charges`: `24000` + `3000` = `27000` (full un-discounted fee).
  - `scholarship_concessions`: **empty (`[]`)**.
- **Code Root Cause**:
  1. `student-onboarding-workflow.service.ts` created `student_fee_assignments` and `student_charges` during Admission offer acceptance / onboarding, but **never created a Finance `scholarship_concessions` record** from `admission_decisions.scholarship_percentage`. Instead, it only created a Term-1 `SCHOLARSHIP_ADJUSTMENT` `payment_transactions` row for the first-quarter gate.
  2. `StudentLedgerService.getStudentLedgerSummary` and `AdminFeeLedger.tsx` read `scholarship_concessions`, so `concessions_count` was `0` and `SCHOLARSHIP_ADJUSTMENT` (when present) was counted under `total_paid_amount` instead of `scholarship_discount_amount`.

## 2. Fixes Implemented

1. **`AdmissionScholarshipSyncService`** ([AdmissionScholarshipSyncService.ts](file:///c:/Users/user/Documents/GitHub/EduTech/apps/backend/src/modules/fees/services/AdmissionScholarshipSyncService.ts)):
   - Idempotently syncs approved `admission_decisions.scholarship_percentage` into `scholarship_concessions` (`status = 'approved' -> 'applied'`), reduces unpaid `student_charge_dues.amount_due` and parent `student_charges.amount` atomically (trigger-safe, never double-discounting `SCHOLARSHIP_ADJUSTMENT` dues or reducing below paid allocations), and inserts `scholarship_concession_approval_history`.
   - Provides `reconcileOrganization` for existing affected students.
2. **Admission-to-Finance Hook** ([student-onboarding-workflow.service.ts](file:///c:/Users/user/Documents/GitHub/EduTech/apps/backend/src/modules/admission-management/services/student-onboarding-workflow.service.ts)):
   - Automatically invokes `AdmissionScholarshipSyncService.syncForStudent` after `StudentLedgerService.assignFeeStructure`.
3. **Finance Ledger Service & Endpoints** ([StudentLedgerService.ts](file:///c:/Users/user/Documents/GitHub/EduTech/apps/backend/src/modules/fees/services/StudentLedgerService.ts), [fees.routes.ts](file:///c:/Users/user/Documents/GitHub/EduTech/apps/backend/src/modules/fees/fees.routes.ts)):
   - Separates `SCHOLARSHIP_ADJUSTMENT` from actual `total_paid_amount`, exposes `total_original_fee_amount`, `scholarship_discount_amount`, `net_payable_amount`, `concessions`, and `pending_admission_scholarship`.
   - Added `POST /fees/scholarships/reconcile/student/:studentId` and `POST /fees/scholarships/reconcile` (`PERMISSIONS.FEES_WAIVER_APPROVE`).
4. **Student Fee Ledger UI** ([AdminFeeLedger.tsx](file:///c:/Users/user/Documents/GitHub/EduTech/apps/web_app/src/modules/fees/pages/AdminFeeLedger.tsx)):
   - Displays `Net Payable / Billed`, `Original`, and `Scholarship -₹X` in the summary KPI card, plus an actionable **Reconcile Scholarship** banner when `pending_admission_scholarship` is detected.

## 3. Verification

- Backend `tsc.cmd --noEmit`: **Passed** (`0`)
- Frontend `tsc.cmd --noEmit`: **Passed** (`0`)
- `admission-scholarship-ledger.spec.ts` (mocked Prisma): **3/3 tests passed**
- `admission-mock-payment-gate.spec.ts`: **7/7 suites passed**
