# EduTrack — Complete Enterprise Admission Workflow Audit & Remediation Blueprint

**Audit Date:** 2026-12-04  
**Scope:** End-to-End Admission Lifecycle (Enquiry -> Lead -> Counselling -> Application -> Documents -> Submission -> Screening/Eligibility -> Interview/Assessment -> Decision -> Offer Letter Generation & Delivery)  
**Governing Database Contract:** `apps/backend/prisma/schema.prisma` (per `.agents/AGENTS.md`)  
**Mode:** Strictly Read-Only Audit (Zero application source files, packages, or database records modified)

---

## 1. Executive Summary

EduTrack's Admission Module currently operates across **three disconnected architectural layers** ("split-brain" backend + dual frontend clients):

1. **Active Stage-1 Prisma Modules**: `apps/backend/src/modules/admission-management/` (`/v1/applications/*`), `apps/backend/src/modules/lead-management/` (`/v1/leads/*`), and `apps/backend/src/modules/student-management/` (`/v1/students/convert-application/:id`) operate directly on `apps/backend/prisma/schema.prisma`.
2. **Legacy Supabase / Mixed Module (`apps/backend/src/modules/admission/`)**: Partially mounted at `/v1/admission/{crm,application,application/documents,evaluation,assessment,enrollment}` in `apps/backend/src/routes.ts:748-753`, plus an unmounted `admission.routes.ts` / `compatibility.routes.ts`. While `EnquiryRepository` and `PublicApplicationService` use Prisma, large portions (`ApplicationRepository`, `DocumentRepository`, `ExamRepository`, `InterviewRepository`, `MeritRepository`, `OfferRepository`, `ConfirmationRepository`, `AuditService`, and `DraftService`) query **30+ non-existent Supabase tables** (`admission_applications`, `application_documents`, `admission_interviews`, `admission_offer_letters`, `admission_offer_templates`, `audit_logs`, `status_history`, etc.) or execute stubbed/mocked responses.
3. **Web & Mobile Frontend Clients**: Active Web Front Office, Parent Portal, and Mobile Parent screens primarily consume `/v1/leads` and `/v1/applications`, but still suffer from legacy endpoints, broken RBAC permission mappings, mocked fee settlement, shadowed workspace routes, and missing offer-letter generation/delivery.

### Key Headline Risks

- **CRITICAL Security & RBAC Escalation**: `SessionService.derivePermissions` (`apps/backend/src/auth/session.service.ts:51`) grants `PARENT` `'admission.application.view'`, and `checkPermission` (`apps/backend/src/rbac/rbac.middleware.ts:244-266`) expands `'admission.application.view'` into `'admission.leads.manage'`, `'admission.approve'`, `'admission.recommend'`, `'admission.enrol'`, and `'admission.assessment.*'`. Any authenticated parent can access `/v1/leads/*`, `/v1/applications/pending`, `/v1/applications/:id/assessment`, and `/v1/applications/:id/decision`.
- **CRITICAL Unauthenticated Account Takeover & OTP Bypass**: `PublicApplicationService.apply` (`PublicApplicationService.ts:286-313`) overwrites `password_hash` of any existing user matching `email` + `org_id` without authentication; `AuthService.verifyOtp` (`auth.service.ts:466-478`) accepts `'123456'` or any 6-digit string.
- **CRITICAL Cross-Tenant IDORs**: Unscoped `org_id` queries exist in `EnquiryRepository.findPossibleDuplicates`, `LeadRepository.findDuplicates`, `LeadRepository.bulkAssignCounselor`, `LeadLifecycleService.updateStatus`, `LeadAssignmentService.assignCounselor`, `AdmissionController.update`/`delete`, `AdmissionService.updateStatus`, `AdmissionAnalyticsController.getTimeline`, `AdmissionDocumentService` (`dto.file_path` signed URL injection), and `AdmissionAssessmentService.upsertAssessmentConfig`.
- **CRITICAL Financial Integrity Bypass**: Both Web (`ApplicationWizardPage.tsx:571-579`, `ParentFeePaymentPage.tsx:244-253`) and Mobile (`useSubmitApplication.ts:95-103`, `[id]/fees.tsx:42-74`) mark admission fees `'paid'` directly via `POST /v1/applications/:id/payment` without Razorpay checkout/signature verification.
- **CRITICAL Offer Letter & State Machine Gaps**: `schema.prisma` has **no** `offer_letters` or `offer_templates` table, **no** PDF generation (`puppeteer` in `package.json` is unused), **no** private storage bucket for offers, and `EvaluationController.sendOffer` (`L273-281`) is a mock stub. `AdmissionDecisionService.recordDecision` allows `rejected -> approved` transitions and `Web` parent offer acceptance fails with `403 Forbidden`.

**Readiness Verdict:** **NOT READY FOR ENTERPRISE PRODUCTION.** Core enquiry/lead/application CRUD works on the happy path for single-tenant demos, but RBAC/ABAC boundaries, state machine enforcement, payment verification, and end-to-end offer letter generation/delivery require structured remediation (Milestones M0–M12).

---

## 2. Repository Discovery

### 2.1 Backend Inventory (`apps/backend/src/`)

- **Core Infrastructure**: `app.ts`, `server.ts`, `routes.ts`, `auth/{auth.middleware,auth.controller,auth.routes,auth.service,crypto.utils,session.service}.ts`, `rbac/{permissions,rbac.middleware,role-normalization,role.service}.ts`, `services/storage.service.ts`, `utils/application-number.util.ts`.
- **Duplicate Middleware Directories**: Both `apps/backend/src/middlewares/` (`audit`, `error`, `idempotency`, `production`, `rate-limit`, `request-id`, `tenant`, `upload`) and `apps/backend/src/middleware/` (`idempotency`, `production`) exist.
- **Active Prisma Admission Modules**:
  - `modules/admission-management/` (50 files): `routes/admission.routes.ts`, `policies/admission.policy.ts`, 6 controllers, 6 services, 7 repositories, 4 query objects, 2 validators, 12 DTOs, 4 test specs. Mounted at `/api/v1/applications`, `/api/applications`, `/api/v1/admission/my`, `/api/v1/admission/apply` (`routes.ts:579-589, 815-816`).
  - `modules/lead-management/` (40 files): `routes/lead.routes.ts`, `policies/lead.policy.ts`, 3 controllers, 7 services, 4 repositories, 4 queries, 2 validators, 9 DTOs, 2 test specs. Mounted at `/api/v1/leads`, `/api/leads` (`routes.ts:811-812`).
  - `modules/student-management/`: `student.routes.ts:16-26` (`GET /approved-applications`, `POST /convert-application/:applicationId`).
- **Legacy/Mixed Admission Module (`modules/admission/`, 197 files)**:
  - Mounted routers (`routes.ts:105-124, 748-753`): `crmRouter`, `documentRouter`, `evaluationRouter`, `assessmentRouter`, `enrollmentRouter`, `applicationRouter`, plus public `PublicApplicationController.apply`, `AdmissionController.create`, `EnquiryController`.
  - **Unmounted/Dead**: `modules/admission/admission.routes.ts` and `modules/compatibility/compatibility.routes.ts` (never mounted in `routes.ts` or `app.ts`).

### 2.2 Frontend & Mobile Inventory

- **Web Public & Parent Portal (`apps/web_app/src/`)**: `Admissions.tsx`, `AdmissionProcess.tsx`, `public/{EnquiryPage,EnquirySuccessPage,RegistrationPage,OtpVerificationPage,RegistrationSuccessPage}.tsx`, `parent/{ParentDashboardPage,ParentSubmittedApplicationPage,ParentDocumentCenterPage,ParentFeePaymentPage,ParentAdmissionStatusPage}.tsx`, `MyApplications.tsx`, `ApplicationWizardPage.tsx` (8 steps), `Applicant360/index.tsx` (`ParentReadOnlyApplicationView` / `Applicant360Profile`).
- **Web Front Office & Operations (`route_registry.tsx`)**: `InquiryListPage.tsx`, `CounsellingPage.tsx`, `ApplicationsManagementPage.tsx`, `DocumentVerificationPage.tsx`, `EntranceExamPage.tsx`, `AdmissionDecisionPage.tsx`, `CampusVisitsPage.tsx`, `FeeCollectionPage.tsx`, `Workspace/index.tsx` (`WorkspaceDashboard` shadowing `/merit`, `/offers`, `/merit/offers`, `/reports`, `/settings`), and broken assessment routes (`InstructionsPage`, `TestPortal`, `SuccessPage`, `MonitoringDashboard`).
- **Unrouted / Legacy Web Files**: `src/features/admissions/*`, `src/features/students/components/Stage1EnrollmentTab.tsx`, and unrouted `modules/admission/pages/{OfferLetterPage,MeritListPage,InterviewPage,ReportsPage,AnalyticsPage,SettingsPage,AdmissionForm,AdmissionReviewList,AdmissionReviewPage,ApplicationDetails,EnrollmentPage}.tsx`.
- **Mobile App (`apps/mobile_app/`)**: Parent-only `(parent)/{index,status,fees,notifications,profile,applications/index,applications/wizard,applications/[id],applications/[id]/{assessment,decision,documents,fees,receipt,timeline}}.tsx`, `(auth)/{login,register,otp}.tsx`, and stub `(admission)/index.tsx`.

### 2.3 Database, Migrations & Test Inventory

- **Prisma Schema**: `apps/backend/prisma/schema.prisma` (5,223 lines). No `prisma/migrations/` folder exists; schema is managed via `apps/database/stage_1/schema/01..11_*.sql`.
- **Tests**: 8 backend admission/lead test specs (mix of unit, mocked concurrency, and manual DB integration), 0 admission tests in `apps/web_app/src/modules/admission/`, 3 unit test files in `apps/mobile_app/tests/unit/`, and outdated Postman collections (`postman/collections/admission.collection.json`, `testing/EduTrack.postman_collection.json`). **None of the admission test suites run in `.github/workflows/ci.yml` or `apps/backend/package.json` `pnpm test`.**

---

## 3. Requirements Traceability

Workspace-wide search confirmed **`Highlevel Requirement Modulewise.pdf`** and **`EduTrach_Accelerators.xlsx`** are **ABSENT** from the repository (`UNVERIFIED`). Traceability below maps the target enterprise admission lifecycle requirements against actual repository artifacts:

| Stage / Requirement                       | Source          | Backend                                                                         | Frontend (Web & Mobile)                                                         | Database (`schema.prisma`)                                                         | Automated Tests                               | Status                                                             |
| ----------------------------------------- | --------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------ |
| **Enquiry Management (Public & Walk-In)** | Prompt §6 C1    | `EnquiryController`, `lead.controller.ts`                                       | `EnquiryPage.tsx`, `InquiryListPage.tsx`                                        | `leads`, `lead_query_types`                                                        | `validation-and-lead-claiming.spec.ts`        | **Partial** (Cross-tenant dup leak, org fallback)                  |
| **Lead Management & Assignment**          | Prompt §6 C2    | `lead-management/*` (`/v1/leads`)                                               | `InquiryListPage`, `CreateLeadModal`, `LeadDetailsSheet`                        | `leads`                                                                            | `lead.service.spec.ts`                        | **Partial** (IDOR on status/assign/bulk, dup race)                 |
| **Counselling & Campus Visits**           | Prompt §6 C3    | `lead-activity`, `lead-visit` controllers                                       | `CounsellingPage`, `CampusVisitsPage`                                           | `lead_activities`, `lead_visits`                                                   | `campus-visits-followups.spec.ts`             | **Partial** (No counsellor ABAC, missing visit Zod)                |
| **Application Creation & Wizard**         | Prompt §6 C4–C5 | `admission.service.ts`, `PublicApplicationService`                              | Web 8-step Wizard, Mobile 8-step Wizard                                         | `admissions_applications`                                                          | `application-number-collision.spec.ts`        | **Partial** (No `draft` enum, mobile grade bug, takeover)          |
| **Document Upload & Verification**        | Prompt §6 C6    | `admission.document.service.ts`, `document.routes.ts`                           | `ParentDocumentCenterPage`, `DocumentVerificationPage`, Mobile `[id]/documents` | `admission_documents`, `document_types`                                            | `admission.service.spec.ts`                   | **Partial** (`file_path` IDOR, no versioning, native gap)          |
| **Application Submission**                | Prompt §6 C7    | `admission.service.ts` (`updateStatus`)                                         | Web/Mobile Step 7 Review & Submit                                               | `admissions_applications.status`                                                   | `parent-lead-application-cardinality.spec.ts` | **Broken** (Default `submitted` bypasses doc check, stale closure) |
| **Screening & Eligibility**               | Prompt §6 C8    | `admission_configurations` (partial), `ApplicationValidator`                    | `ApplicationsManagementPage`                                                    | `admission_configurations`                                                         | None                                          | **Partial** (Age/eligibility rules not enforced on submit)         |
| **Interview & Assessment**                | Prompt §6 C9    | `admission.assessment.service.ts`; legacy `evaluationRouter`/`assessmentRouter` | `EntranceExamPage`, broken `TestPortal`                                         | `assessment_configurations`, `application_assessments` (**no `interviews` table**) | None                                          | **Partial / Broken** (No interview DB model, parent RBAC bypass)   |
| **Admission Decision & Approval**         | Prompt §6 C10   | `admission.decision.service.ts`                                                 | `AdmissionDecisionPage`, `ParentAdmissionStatusPage`, Mobile `[id]/decision`    | `admission_decisions`                                                              | `parent-idor-authorization.spec.ts`           | **Partial** (`rejected -> approved` allowed, 403 on parent accept) |
| **Offer Letter Generation**               | Prompt §6 C11   | Stub `OfferService.ts` (ghost tables), `puppeteer` unused                       | `OfferLetterPage` unrouted / shadowed                                           | **MISSING** (`offer_letters` / `offer_templates` absent)                           | Mocked unit test only                         | **Missing / Broken**                                               |
| **Offer Letter Delivery & Access**        | Prompt §6 C12   | Stub `EvaluationController.sendOffer` (`L273`), `NotificationSubscriber`        | Missing Web/Mobile offer PDF download & mobile accept UI                        | `notifications` (in-app only; no delivery log)                                     | `notification.service.spec.ts` (in-app only)  | **Missing / Broken**                                               |

---

## 4. Current Admission Architecture

```mermaid
flowchart TD
    Web["Web App (React + Vite)"] -->|"/v1/leads, /v1/applications"| API["Express 4 API (/api)"]
    Web -->|"Legacy /v1/admission/* & direct supabase.from()"| Ghost["Ghost Supabase Tables (Missing in schema.prisma)"]
    Mobile["Mobile App (Expo Parent)"] -->|"/v1/applications, /v1/parents/lifecycle"| API
    API -->|"Prisma ORM"| PG["Supabase PostgreSQL (schema.prisma)"]
    API -->|"Direct Supabase Client"| Ghost
    API -->|"StorageService"| Bucket["Supabase Storage (admission-documents)"]
    API -->|"EventBus -> NotificationSubscriber"| Notif["In-App Notifications + WebSocket"]
```

---

## 5. End-to-End Admission Lifecycle

Tracing the target 19-step lifecycle from Enquiry to Offer Letter receipt reveals major breaks at **Stage 6 (Draft/Submission)**, **Stage 11–12 (Screening/Interview)**, **Stage 14–15 (Decision & Offer Acceptance)**, and **Stage 16–19 (Offer Letter Generation, Validation, Delivery & Download)**:

- **Enquiry -> Lead -> Counselling**: Works via `leads`, `lead_activities`, `lead_visits`, but lacks duplicate prevention, counsellor ABAC ownership, and cross-tenant guards on `bulk-assign` / `status`.
- **Application Creation -> Docs -> Submit**: `admissions_applications` defaults to `submitted` (no `draft` state in `schema.prisma`), letting applications skip mandatory document checks. Mobile Wizard drops `academic_year_grade_id`, silently assigning the first active grade in DB.
- **Assessment -> Decision**: Single 1:1 `application_assessments` row cannot store both entrance exam + interview; `AdmissionDecisionService` lacks state transition validation (`rejected -> approved` succeeds).
- **Offer Generation -> Delivery -> Receipt**: No PDF renderer, no template versioning, no `offer-letters` bucket, no email/SMS delivery tracking, Web parent "Accept Offer" returns `403`, and Mobile has no Accept/Download UI.

---

## 6. Backend Audit

Full endpoint-by-endpoint and service-level findings are detailed in Sections 9–18 and Section 21. Key backend structural defects:

1. **Unmounted / Dead Code**: `apps/backend/src/modules/admission/admission.routes.ts` and `compatibility/` are unmounted; `modules/admission/` contains 197 files mixing Prisma with 30+ non-existent Supabase tables.
2. **Duplicate Middlewares**: `middlewares/idempotency.middleware.ts` and `middleware/idempotency.middleware.ts` both query non-existent `request_tracking` and silently fail open (`catch { next(); }`).
3. **N+1 Queries & Unpaginated Endpoints**: `ApplicationController.listMine` (`L81-94`), `LeadService.listLeads` (`L47-53`), `AdmissionPendingQuery` (hardcoded `take: 50`), `AdmissionAssessmentRepository.getAnalytics` (loads 1,000 rows in JS), `StudentService.getApprovedApplications` (unpaginated).

---

## 7. Frontend Audit

### 7.1 Web Application Defects

- **Shadowed Workspace Routes**: `route_registry.tsx:1152-1207` mounts `<WorkspaceDashboard />` for `/app/admissions/{merit,offers,merit/offers,reports,settings}`. `Workspace/index.tsx:16-22` checks `hasPermission('admission.enquiry.create')` first, dropping Admins and Admission Officers into `<ReceptionistDashboard />`.
- **Broken Deep-Links & Aliases**: `AdmissionDecisionPage.tsx:491` navigates staff to `/app/admissions/${id}` (parent-guarded) instead of `/app/admissions/application/${id}`. `/app/admissions/enrollment` renders `AdmissionDecisionPage`; `/app/admissions/interviews` renders `CampusVisitsPage`.
- **Broken Assessment Portal**: `InstructionsPage`, `TestPortal`, `MonitoringDashboard` (`route_registry.tsx:1210-1234`) use non-existent permissions (`admission.assessment.write/manage`) and query non-existent Supabase tables directly from the browser.
- **Wizard State & Closure Bugs**: `ParentReviewSubmitStep.tsx:41-52` pre-checks legal consent (`true`) and hits a stale React closure on first Submit click (`ApplicationWizardPage.tsx:440`). `localStorage` draft restores `uploadedDocs` metadata while `selectedFiles` binaries vanish on refresh, blocking Step 7 submit (`L417-426`). `submissionProgress` is updated 5 times but never rendered.
- **Dead / Broken API Mutations**: `shared/api/admission.api.ts:611` (`verifyDocument` uses `POST` instead of `PATCH`) and `L708` (`collectFee` calls non-existent `/fees`). `modules/admission/admission.api.ts` queries non-existent Supabase `admission_fees`, `audit_logs`, `status_history`.

### 7.2 Mobile Application Defects

- **Entry Routing Split**: `app/index.tsx:14` redirects to `ROUTES.MAIN.HOME`, whereas `useLogin.ts:41` and `(auth)/*` redirect to `ROUTES.PARENT.DASHBOARD`. `src/constants/routes.ts:30,32` contains dead paths.
- **Mobile Wizard Wrong-Grade Bug**: `wizard.tsx:400-405` omits `academicYears` props to `WizardStep4Academics`; `useSubmitApplication.ts:30-46` sends `'org_main'` / `'ay_current'` and drops `grade_applied_for`, causing backend `AdmissionService.createApplication:144-150` to pick the first active grade in DB.
- **Status Tracker Bugs (`status.tsx`)**: `L349-350` treats `marks_obtained === null` as completed (`null !== undefined === true`); `L155` checks non-existent `resubmission_requested` boolean instead of `verify_status === 'resubmission_requested'`; `L161` hardcodes `500` fee; `L166-169` misses `'waived'`; `L233` counts total uploaded docs instead of distinct mandatory `document_type_id`s.
- **Missing Mobile Offer UI**: `[id]/decision.tsx` and `DecisionCard.tsx` are read-only with no Accept/Reject or PDF download.

---

## 8. Database Audit

### 8.1 Admission ER Diagram (`apps/backend/prisma/schema.prisma`)

```mermaid
erDiagram
    organizations ||--o{ academic_years : "has"
    organizations ||--o{ admission_configurations : "configures"
    organizations ||--o{ leads : "owns"
    organizations ||--o{ admissions_applications : "owns"
    organizations ||--o{ document_types : "defines"
    academic_years ||--o{ academic_year_grades : "contains"
    academic_years ||--o{ admissions_applications : "scopes"
    grades ||--o{ academic_year_grades : "mapped_in"
    academic_year_grades ||--o{ leads : "targets"
    academic_year_grades ||--o| assessment_configurations : "configures"
    leads ||--o{ lead_activities : "logs"
    leads ||--o{ lead_visits : "schedules"
    leads ||--o{ admissions_applications : "converts_to (missing @unique in Prisma)"
    admissions_applications ||--o{ admission_documents : "attaches"
    document_types ||--o{ admission_documents : "classifies"
    admissions_applications ||--o| application_assessments : "evaluated_by"
    assessment_configurations ||--o{ application_assessments : "governs"
    admissions_applications ||--o| admission_decisions : "decided_by"
    admissions_applications ||--o| admission_fee_payments : "billed_by"
    admissions_applications ||--o| students : "provisions"
```

### 8.2 Verified Schema & SQL Migration Defects

1. **Prisma vs SQL Drift (`admissions_applications.lead_id`)**: SQL `10_admission_enquiry_alterations.sql:184-186` defines partial unique index `ux_admissions_applications_lead_id`, whereas `schema.prisma:196,224` omits `@unique`, breaking `LeadLifecycleService`'s `P2002` concurrency catch.
2. **Missing Columns & Models in `schema.prisma`**:
   - No `branches` / `branch_id` model/column anywhere.
   - No `offer_letters` / `admission_offer_templates` models (offers cannot persist PDFs, templates, versions, or delivery status).
   - No `admission_interviews` model (`application_assessments` has `@unique(application_id)` limiting to 1 record).
   - `application_status` enum (`L4386-4397`) lacks `draft`, `offered`, and `enrolled`.
   - `admissions_applications` lacks direct `academic_year_grade_id` / `grade_id` column (only indirectly via `leads`).
3. **Unsafe Cascade Deletes**: `academic_years -> admissions_applications` (`onDelete: Cascade`), `academic_year_grades -> student_enrollments` (`Cascade`), and `admissions_applications -> admission_documents / admission_fee_payments / admission_decisions` (`Cascade`) risk wiping audit/payment records and stranding Supabase Storage binaries.
4. **Missing & Redundant Indexes**: `admission_fee_payments` has zero indexes beyond PK/unique; `leads` lacks indexes on `contact_phone`, `contact_email`, `(org_id, stage)`; `admissions_applications` lacks index on `created_by` and misnames `ix_admissions_applications_academic_year_grade` on `[academic_year_id]`; redundant duplicate indexes exist on `leads.org_id` and `lead_number`/`application_number`.
5. **SQL Script Defects (`apps/database/stage_1/schema/`)**:
   - `02_enums.sql`: Duplicate `notification_category` (`L329, L337`), missing `notification_priority`.
   - `04_tables.sql`: Missing commas at `L40-43` (`organizations`) and `L1283-1284` (`student_enrollments`).
   - `07_triggers.sql:194`: Stray `Create` token aborts trigger creation for `admission_decisions`, `admission_fee_payments`, `students`, `student_parents`, `student_enrollments`.
   - `08_rls.sql`: Enables RLS **only** on `chatbot_sessions` & `chatbot_messages`; zero SQL RLS policies exist in repo for admission/lead tables, and `withRlsContext` (`rlsContext.ts`) has zero production callers.

---

## 9. API Audit

- **Mounted Admission Endpoints**: Split across `/api/v1/applications` (`admission.routes.ts`), `/api/v1/leads` (`lead.routes.ts`), `/api/v1/admission/*` (`routes.ts:103-124, 579-589, 748-753`), and `/api/v1/students/convert-application/:id`.
- **Validation & Contract Gaps**:
  - `limit` vs `pageSize`: Web `AdmissionDecisionPage`, `FrontOfficeExecutiveDashboard`, and `ParentDocumentCenterPage` send `?limit=`, while `searchApplicationSchema` expects `pageSize`.
  - `verify-document.dto.ts:5-6` allows blank `verification_remarks` on `rejected` / `resubmission_requested`.
  - `lead-visit.controller.ts` lacks Zod validation on `POST /visits` and `PATCH /visits/:id`.
  - `create-application.dto.ts:37-40` accepts client `status` (allowing `status: 'approved'` on `POST`).
  - `idempotency.middleware.ts` fails open and lacks `(org_id, user_id, route)` scoping.

---

## 10. Authentication Audit

- **`AuthService.verifyOtp` (`apps/backend/src/auth/auth.service.ts:466-478`)**: Accepts `'123456'` or any 6-digit string without persisted OTP lookup/expiry; `AuthService.registerParent` (`L404-414`) activates user before OTP verification; Web `OtpVerificationPage.tsx:253-260` fakes Resend; Mobile `otp.tsx` lacks Resend.
- **`PublicApplicationService.apply` (`PublicApplicationService.ts:286-313`)**: Unauthenticated account takeover via `tx.users.update({ password_hash })` when an existing `email` matches in `org_id` (defaulting password to `'Welcome#123'`), unprotected by `authRateLimiter`.
- **`checkLoginApproval` (`auth.middleware.ts:174-205`)**: Explicitly permits `PENDING` users onto `/v1/admission/*` routes, which is intentional for onboarding but dangerous when paired with the RBAC bugs below.

---

## 11. RBAC Audit

- **Root Cause 1 (`session.service.ts:51`)**: `PARENT` is granted `'admission.application.view'`.
- **Root Cause 2 (`rbac.middleware.ts:244-266`)**: `checkPermission` grants `'admission.leads.manage'`, `'admission.enquiry.view'`, `'admission.recommend'`, `'admission.approve'`, `'admission.enrol'`, and `'admission.assessment.*'` to anyone holding `'admission.application.view'` (`L260`). Result: **Every Parent passes staff-only RBAC guards** on `/v1/leads/*`, `/v1/applications/:id/assessment`, `/v1/applications/:id/decision`, `/v1/applications/assessment-configs`, `/v1/applications/pending`, and `/v1/applications/dashboard`.
- **Root Cause 3 (`session.service.ts:95-145`)**: All staff roles (`TEACHER`, `FACULTY`, `RECEPTIONIST`, `COUNSELLOR`, `EXAM_CELL`, `ADMIN`, `PRINCIPAL`) receive identical admission approval, deletion, and lead-management permissions.
- **Root Cause 4 (`admission.policy.ts:36-38`)**: `canManagePayments()` checks `PERMISSIONS.FEES_VIEW`, which `STUDENT` holds (`session.service.ts:184`).
- **Root Cause 5 (Legacy `modules/admission/` RBAC Drift)**: `document.routes.ts` & `evaluation.routes.ts` reference ungranted permissions (`admission.document.upload`, `admission.offer.manage`, etc.) causing 403s, while `/offer/accept`, `/offer/reject`, `/timeline/:applicationId`, and all `/v1/admission/assessment/*` routes have **zero `checkPermission`**.

---

## 12. ABAC Audit

- **Tenant Isolation Failures (`org_id`)**:
  - `LeadRepository.findDuplicates` & `EnquiryRepository.findPossibleDuplicates`: Zero `org_id` filter -> cross-tenant PII leak.
  - `LeadRepository.bulkAssignCounselor`: `WHERE lead_id IN (...)` without `org_id`.
  - `LeadLifecycleService.updateStatus` & `LeadAssignmentService.assignCounselor`: Omit `org_id` checks.
  - `AdmissionController.update` & `AdmissionController.delete` & `AdmissionService.updateStatus`: Omit `org_id` for staff.
  - `AdmissionAnalyticsController.getTimeline`: Zero `org_id` and zero parent ownership check.
  - `AdmissionAssessmentService.upsertAssessmentConfig` & config fallback (`L67-76`): Upserts/reads `assessment_configurations` without verifying `academic_year_grades -> academic_years.org_id`.
  - `ApplicationController.enforceAccess`, `EvaluationController.enforceApplicationAccess` (silent fallthrough without `throw`), `EnrollmentController.enforceApplicationAccess` (silent fallthrough), `DocumentController.verify/reject`: Omit `org_id` for staff.
- **Counsellor & Branch Isolation**:
  - `COUNSELLOR` has no `assigned_counsellor_id` self-scoping across `lead.controller.ts`, `lead-visit.controller.ts`, or `lead-activity.controller.ts` (`LeadActivityRepository.findFollowUpsDue` ignores `staff_id`).
  - `CounselorDashboard.tsx:41-46` shows all unassigned leads to every counsellor.
  - Multi-branch isolation (`branch_id`) is **not supported** in `schema.prisma`.

---

## 13. Document Management Audit

- **Storage Bucket**: `'admission-documents'` is auto-created by `StorageService` without SQL `storage.objects` RLS policies or bucket-level MIME/size enforcement.
- **Critical `file_path` IDOR (`admission.document.service.ts:69, 188, 293-306`)**: Accepting client `dto.file_path` without binary upload allows pointing `storage_path` to another org's bucket key (`<OTHER_ORG_ID>/...`) or external `https://` URLs, bypassing prefix isolation when `StorageService.getSignedUrl` generates a signed URL.
- **Missing Versioning & Post-Approval Lock**: `@@unique([application_id, document_type_id])` forces destructive `upsert` + deletion of old binaries; `uploadDocument`, `verifyDocument`, and `deleteDocument` do not block modifications after `approved`/`rejected`/`withdrawn`.
- **Legacy `document.routes.ts`**: Runs 200MB Multer memory upload _before_ `checkPermission`, allows DOC/DOCX without magic bytes, uses `NoOpVirusScanner`, and queries ghost Supabase tables.
- **Mobile & Web UI Gaps**: Mobile native pickers skip 0-byte & extension checks; `DocumentStatusCard.tsx` misses `resubmission_requested`; Web `ParentDocumentCenterPage.tsx` misses `?appId=` query param and passes `studentId` as `applicationId` for enrolled children.

---

## 14. Interview and Evaluation Audit

- **No Interview Model in `schema.prisma`**: `application_assessments` (`@unique application_id`) only supports 1 assessment record per application. Legacy `InterviewRepository` / `ExamRepository` target non-existent Supabase tables (`admission_interviews`, `admission_exam_*`).
- **Assessment Portal Broken**: Web routes `/app/admissions/entrance-assessment*` and `/app/admissions/assessment-monitor` use ungranted permissions and query ghost Supabase tables directly; `AssessmentEngineController.requestOTP` returns `{ otp }` in HTTP JSON; `/app/admissions/interviews` is aliased to `CampusVisitsPage` (no active interview scoring UI exists).
- **Broken Evaluation Gates**: `AdmissionAssessmentService.recordAssessment:22-32` checks only `verify_status: 'pending'` count === 0 (passing with 0 docs or `rejected` docs), and never checks `app.status` against `rejected`/`withdrawn`.

---

## 15. Approval Workflow Audit

- **Missing Tiered Approval**: Any staff role (`TEACHER`, `RECEPTIONIST`, `COUNSELLOR`) and `PARENT` (via RBAC escalation) passes `AdmissionPolicy.canManageDecisions()` (`admission.approve`).
- **State & Prerequisite Bypasses (`AdmissionDecisionService.recordDecision:11-118`)**:
  - Does not call `ApplicationValidator.validateStatusTransition` -> **`rejected -> approved`** and **`withdrawn -> approved`** succeed.
  - Document gate only checks `pending === 0` (allows approval with 0 uploaded docs or `rejected` docs).
  - Never checks whether required assessment (`assessment_required = true`) passed.
  - Uses `upsert` on `admission_decisions` (`@unique application_id`) with no optimistic concurrency lock or history log, silently overwriting prior decisions.
- **Parent Offer Acceptance Broken**: Web `acceptOffer` calls `POST /v1/applications/:id/decision` -> `403 Forbidden` (if RBAC fixed) and expects `{ enrolled }` not returned; Mobile has no Accept/Reject UI.

---

## 16. Offer Letter Audit

- **Schema**: **ABSENT.** No `offer_letters`, `admission_offer_templates`, `offer_version`, `pdf_storage_path`, `issued_at`, `accepted_at`, or `signatory_id` columns/tables exist in `schema.prisma`.
- **Templates & Versioning**: `GET /v1/admission/crm/offer-templates` (`crm.routes.ts:182-196`) queries non-existent `admission_offer_templates`.
- **PDF Generation & Storage**: `puppeteer` (`package.json:57`) is completely unused in `apps/backend/src/`. Zero HTML-to-PDF rendering, zero checksum/integrity hashing, zero private `offer-letters` bucket storage.
- **Generation Guard & Reissue**: `OfferService.generateOffer` queries ghost Supabase tables, never checks `application.status === 'approved'` (cannot block `rejected` apps), and has no reissue/revocation workflow.
- **Web & Mobile UI**: Web `/app/admissions/offers` shadows into `ReceptionistDashboard` via `WorkspaceDashboard`; `OfferLetterPage.tsx` is unrouted; Mobile has zero offer letter download/view capability.

---

## 17. Notification Audit

- **Stubbed Offer Dispatch**: `EvaluationController.sendOffer` (`L273-281`) is a mock stub returning `200 OK` without sending email/SMS/in-app notifications.
- **In-App Only Subscriber**: `NotificationSubscriber` (`notification.subscriber.ts:251-308`) creates `notifications` rows + WebSocket pushes on domain events, but `resolveApplicationRecipient` (`L68-78`) falls back to **an arbitrary org staff member** if parent user resolution fails.
- **Missing Delivery Tracking**: No Email/SMS/WhatsApp provider integration, no retry queue, and no tracking separating `generated` vs `issued` vs `dispatched` vs `delivered` vs `downloaded`.

---

## 18. State Machine Audit

| Current State                         | Action                                           | Next State (Code)                      | Authorized Role (Expected vs Actual)                                                   | Preconditions & Gaps                                                                              |
| ------------------------------------- | ------------------------------------------------ | -------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| _(New)_                               | `POST /v1/applications`                          | Client `dto.status` or `submitted`     | **Expected:** Parent/Staff -> `draft`<br>**Actual:** Parent/Staff can pass `approved`! | **Gap:** No `draft` enum in `schema.prisma`; skips mandatory docs.                                |
| `submitted`                           | Verify Docs (`PATCH /documents/:id/verify`)      | `documents_pending` / `under_review`   | **Expected:** Admission Officer<br>**Actual:** Any staff                               | **Gap:** Docs can be verified/deleted after `approved`/`rejected`.                                |
| `under_review` / `assessment_pending` | Record Assessment (`POST /:id/assessment`)       | `under_review`                         | **Expected:** Exam Cell / Reviewer<br>**Actual:** **PARENT** + any staff               | **Gap:** Passes with 0 docs or `rejected` docs; allows `rejected` apps.                           |
| `under_review` / **ANY**              | Record Decision (`POST /:id/decision`)           | `approved` / `waitlisted` / `rejected` | **Expected:** Principal / HOI / Committee<br>**Actual:** **PARENT** + any staff        | **Gap:** `rejected -> approved` allowed; overwrites prior decision.                               |
| `approved`                            | Generate & Issue Offer                           | _(Missing `offered` state)_            | **Expected:** Admission Officer                                                        | **Gap:** No DB table, no PDF, no offer state machine.                                             |
| `approved` (Offer)                    | Parent Accept Offer                              | `approved` / `enrolled`                | **Expected:** Owning Parent<br>**Actual:** 403 on Web; missing on Mobile               | **Gap:** No `offered -> offer_accepted` state; `acceptOffer` hits staff `/decision`.              |
| `approved`                            | Enrol (`POST /students/convert-application/:id`) | _(Missing `enrolled` state)_           | **Expected:** Admin / Admission Officer                                                | **Gap:** `application_status` lacks `enrolled`; gates on fee `paid` (bypassed by MVP simulation). |

---

## 19. Edge Case Analysis

| #   | Scenario                                        | Expected Behavior                                         | Current Behavior                                                                                                | Root Cause                                                       | Risk         | Recommended Fix                                                  | Automated Test                         |
| --- | ----------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------ | ---------------------------------------------------------------- | -------------------------------------- |
| 1   | Parent submits same app twice                   | Idempotent single submission                              | Second click or concurrent POST creates duplicate or 500; `idempotency` fails open                              | `request_tracking` missing; `lead_id` not `@unique` in Prisma    | **HIGH**     | Lock `lead_id` in `$transaction` + DB-backed idempotency         | Concurrent `POST` submission test      |
| 2   | Two users convert same lead simultaneously      | Only 1 app created; second returns existing               | Two distinct `admissions_applications` rows created                                                             | `schema.prisma:196` lacks `@unique(lead_id)`                     | **HIGH**     | `SELECT ... FOR UPDATE` on `leads` in `$transaction` + `@unique` | Parallel `Promise.all` `/convert` test |
| 3   | Two reviewers approve same app simultaneously   | Optimistic lock blocks second overwrite                   | Silent `upsert` overwrites `decided_by` & remarks                                                               | `admission_decisions.upsert` lacks `updated_at` check            | **HIGH**     | Conditional `updateMany` with `expected_updated_at` + history    | Concurrent `/decision` test            |
| 4   | App approved while mandatory docs unverified    | Blocked with `422/400`                                    | Allowed if 0 docs uploaded or all docs `rejected`                                                               | Gate checks `pending === 0` instead of `verified >= mandatory`   | **CRITICAL** | Count distinct `verified` mandatory `document_type_id`s          | Approval w/ 0 & rejected docs test     |
| 5   | Rejected app receives offer letter request      | Blocked (`409 INVALID_STATE`)                             | `OfferService` doesn't check status; `/decision` allows `rejected->approved`                                    | Missing state check & offer state machine                        | **CRITICAL** | Enforce `app.status === 'approved'` before offer generation      | Offer gen on `rejected` app test       |
| 6   | Counsellor accesses unassigned lead             | Blocked (`403`) or pool-scoped                            | Full read/write across all org leads; UI shows unassigned in `myLeads`                                          | Missing `staff_id` ABAC check & `CounselorDashboard.tsx:41`      | **HIGH**     | Add `isCounsellorOnly` `where: { assigned_counsellor_id }`       | Counsellor ABAC negative test          |
| 7   | Parent changes `application_id` in request      | Blocked (`403`)                                           | Blocked on `GET /:id`, **SUCCEEDS on `GET /:id/timeline`**                                                      | `getTimeline` omits ownership & `org_id`                         | **CRITICAL** | Enforce `orgId` + `parentUserId` in `getTimeline`                | Cross-parent `/timeline` IDOR test     |
| 8   | User changes `tenant_id` / `org_id` in payload  | Ignored or `403 TENANT_MISMATCH`                          | `POST /v1/applications` uses `dto.org_id` over `userOrgId`                                                      | `admission.service.ts:43-46` trusts body `org_id`                | **CRITICAL** | Derive `org_id` strictly from `req.tenantOrgId`                  | Cross-tenant `dto.org_id` spoof test   |
| 9   | Staff accesses another branch's application     | Blocked (`403`)                                           | No `branch_id` model exists; staff can also access other orgs via `PATCH/DELETE /:id`                           | Missing `branches` schema + missing `orgId` in `update`/`delete` | **CRITICAL** | Enforce `orgId` on all queries; plan `branch_id` schema          | Cross-org `PATCH/DELETE` IDOR test     |
| 10  | Document upload succeeds, DB record fails       | Storage object rolled back                                | `admission.document.service.ts` cleans up storage; legacy `DocumentService` does not                            | Legacy lacks compensating delete                                 | **MEDIUM**   | Decommission legacy `DocumentService`; keep compensating delete  | Simulated DB failure cleanup test      |
| 11  | DB record created, PDF generation fails         | Transactional rollback or `generation_failed` retry state | N/A — no PDF generation exists yet                                                                              | Offer PDF pipeline unimplemented                                 | **HIGH**     | Create PDF before finalizing offer status / retryable job state  | Mocked Puppeteer failure test          |
| 12  | Offer letter generated twice                    | Idempotent return or versioned reissue                    | Overwrites/creates unversioned row                                                                              | No `offer_letters` versioning schema                             | **HIGH**     | Unique active version constraint + explicit reissue endpoint     | Duplicate offer generation test        |
| 13  | Offer letter reissued after correction          | Prior version marked `superseded`; v2 issued              | Not supported                                                                                                   | No `offer_letters` schema                                        | **MEDIUM**   | Supersede v1 inside `$transaction`, issue v2                     | Reissue & v1 link revocation test      |
| 14  | Application modified after approval             | Blocked (`409` immutable)                                 | `PATCH /v1/applications/:id` & doc upload/delete succeed                                                        | No post-submit/post-approval lock                                | **HIGH**     | Lock edits when `status` in `['submitted', ... 'approved']`      | Post-approval `PATCH` 409 test         |
| 15  | Academic year becomes inactive mid-process      | New submissions/approvals blocked or warned               | Not checked during submit/decision/offer                                                                        | `admission.service` ignores `academic_years.status`              | **MEDIUM**   | Validate `academic_years.status` on submit & decision            | Inactive year submission test          |
| 16  | Class/grade becomes unavailable after submit    | Flagged at review/enrollment; seat check enforced         | Not checked (`grades.is_active` / `sections.capacity` ignored on decision)                                      | Missing capacity/active-grade check                              | **MEDIUM**   | Check `academic_year_grades.is_active` & seat capacity           | Inactive grade decision test           |
| 17  | Notification provider unavailable               | App/offer state still commits; retry queued               | `NotificationSubscriber` logs error, no retry queue; `sendOffer` is a mock                                      | No outbox/retry mechanism                                        | **MEDIUM**   | Transactional outbox / retryable notification job                | Simulated provider outage test         |
| 18  | Offer letter link accessed by unauthorized user | `403` (never raw public URL)                              | Legacy `signed-url` allows arbitrary `storage_path`; no offer download endpoint                                 | `dto.file_path` injection & missing offer endpoint               | **CRITICAL** | Private bucket + short-lived signed URL behind auth+ABAC         | Unauthorized signed-URL test           |
| 19  | User loses permission mid-processing            | Next request immediately `403`                            | `SessionService` hydrates DB roles per request, but `rbac.middleware.ts:260` leaks perms via `APPLICATION_VIEW` | Broad RBAC hierarchy fallback                                    | **CRITICAL** | Remove `APPLICATION_VIEW` expansion & check DB perms             | Revoked-role mid-flow 403 test         |
| 20  | API restarts during multi-step operation        | Atomic state preserved; no partial orphan                 | `ApplicationService.createApplication` leaves orphan `leads`; Web wizard loses `selectedFiles`                  | Missing `$transaction`; client-only file state                   | **HIGH**     | Wrap multi-step writes in `$transaction`; early draft save       | Simulated mid-tx abort test            |

---

## 20. Performance and Reliability

- **N+1 Queries**: `ApplicationController.listMine` (`L81-94`), `LeadService.listLeads` (`L47-53`), `EnquiryService.listEnquiries` (`L245-270`).
- **In-Memory Aggregations & Unbounded Queries**: `AdmissionAssessmentRepository.getAnalytics` loads 1,000 rows into Node memory; `StudentService.getApprovedApplications` & duplicate checks lack `take` limits; `AdmissionPendingQuery` caps at 50 without pagination.
- **Memory Uploads**: Legacy `document.routes.ts` buffers up to `20 x 10MB = 200MB` in RAM _before_ RBAC checks.
- **PDF Concurrency Risk**: `puppeteer` (`package.json:57`) is unused; launching headless Chromium per HTTP request without a bounded browser pool/queue will cause OOM/timeouts under bulk offer issuance.
- **Non-Atomic Counters**: `LeadRepository.create` (`count() + 1`) and `StudentService` admission number generation risk race collisions under concurrent load.

---

## 21. Complete Bug Register

| ID         | Severity     | Module                        | File                                                                                                                                                              | Line                                             | Bug                                                                                                                                                                   | Root Cause                                                                         | Business Impact                                                              | Recommended Fix                                                                                    | Test                                             |
| ---------- | ------------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| **BUG-01** | **CRITICAL** | RBAC / Auth                   | `session.service.ts`, `rbac.middleware.ts`                                                                                                                        | `51`, `244-266`                                  | `PARENT` inherits `leads.manage`, `approve`, `recommend`, `enrol`, `assessment.*`                                                                                     | `PARENT` given `APPLICATION_VIEW` + `rbac.middleware` expands it                   | Parents can access all leads, approve own apps, alter configs                | Remove `APPLICATION_VIEW` from `PARENT`; remove L260 expansion                                     | RBAC matrix test for `PARENT`                    |
| **BUG-02** | **CRITICAL** | Auth / Public Apply           | `PublicApplicationService.ts`                                                                                                                                     | `286-313`                                        | Unauthenticated `public-apply` overwrites existing user's `password_hash`                                                                                             | Auto-upsert user password on email match                                           | Account takeover of any user/admin in org                                    | Reject existing email with `409`; require login                                                    | `public-apply` existing email test               |
| **BUG-03** | **CRITICAL** | Auth / OTP                    | `auth.service.ts`, `OtpVerificationPage.tsx`                                                                                                                      | `466-478`, `253-260`                             | `verifyOtp` accepts any 6 digits; Web Resend fakes toast; Mobile lacks Resend                                                                                         | Stubbed OTP check without persisted token                                          | Unverified signup & broken resend UX                                         | Persist hashed expiring OTP + real `/resend-otp`                                                   | OTP invalid/expired/resend tests                 |
| **BUG-04** | **CRITICAL** | Admission Docs                | `admission.document.service.ts`, `storage.service.ts`                                                                                                             | `69,188,293`, `56-77`                            | Client `dto.file_path` accepted verbatim & signed without prefix check                                                                                                | Legacy JSON `file_path` fallback                                                   | Cross-tenant bucket file read & phishing URLs                                | Require `req.file`; enforce `${orgId}/${appId}/` prefix                                            | Cross-org `file_path` injection test             |
| **BUG-05** | **CRITICAL** | Leads / Enquiry               | `EnquiryRepository.ts`, `lead.repository.ts`, `lead.lifecycle.service.ts`, `lead.assignment.service.ts`                                                           | `384-406`, `41-69,292`, `16-26`, `67-77`         | Duplicate checks, `bulkAssignCounselor`, `updateStatus`, `assignCounselor` omit `org_id`                                                                              | Missing `org_id` in Prisma `where` clauses                                         | Cross-tenant PII leak & lead tampering                                       | Enforce mandatory `orgId` in all repo `where` clauses                                              | Cross-tenant IDOR integration suite              |
| **BUG-06** | **CRITICAL** | Admission App                 | `admission.controller.ts`, `admission.service.ts`, `admission-analytics.controller.ts`                                                                            | `58-94`, `43-46,505`, `16-24`                    | `PATCH/DELETE /:id`, `PATCH /:id/status`, `GET /:id/timeline` lack `orgId` (and `timeline` lacks parent check); `POST` trusts `dto.org_id` & `dto.status: 'approved'` | Missing tenant/ownership scoping & unstripped DTO fields                           | Cross-tenant app edit/delete, PII leak, self-approval                        | Lock `orgId` to `req.tenantOrgId`, ignore client `status`, scope `timeline`                        | Cross-tenant/parent IDOR & self-approve test     |
| **BUG-07** | **CRITICAL** | Fees / Payment                | `admission.policy.ts`, `admission.payment.service.ts`, Web & Mobile wizards/fees                                                                                  | `36-38`, `240-248`, `571-579`, `95-103`          | `canManagePayments` uses `FEES_VIEW` (`STUDENT` holds it); Web/Mobile mark fees `'paid'` without Razorpay                                                             | MVP simulation left in production code                                             | Unpaid applications marked `'paid'` and eligible for enrollment              | Gate online pay behind Razorpay order + HMAC verify; restrict `POST /payment` to Finance/Admin     | Unverified payment 403 & Razorpay verify test    |
| **BUG-08** | **CRITICAL** | Assessment / Decision         | `admission.assessment.service.ts`, `admission.decision.service.ts`                                                                                                | `22-76,167`, `11-118`                            | `pending === 0` gate passes with 0 docs or `rejected` docs; `upsertAssessmentConfig` lacks `orgId`; `recordDecision` allows `rejected -> approved`                    | Weak gate predicate, missing org check, missing transition check                   | Unverified/rejected apps approved; cross-org config overwrite                | Verify distinct mandatory `verified` docs, enforce `ALLOWED_TRANSITIONS`, check `orgId`            | `rejected->approved` & 0-doc approval tests      |
| **BUG-09** | **CRITICAL** | Offer Letter                  | `schema.prisma`, `OfferService.ts`, `EvaluationController.ts`, `evaluation.routes.ts`                                                                             | `114-137`, `17-195`, `273-321`, `71-94`          | Zero `offer_letters`/`templates` tables, zero PDF generation, `sendOffer` is a mock stub, `/offer/accept` has no auth/ABAC                                            | Legacy ghost-table code never migrated to Prisma + Puppeteer                       | Cannot generate, validate, sign, store, or deliver real offer letters        | Add `offer_templates`/`offer_letters` schema + Puppeteer PDF + private storage + delivery tracking | E2E offer PDF gen, delivery & download auth test |
| **BUG-10** | **CRITICAL** | Assessment Engine             | `assessment.routes.ts`, `AssessmentEngineController.ts`, `TestPortal.tsx`                                                                                         | `9-16`, `27-43`, `65-97`                         | Zero RBAC/ownership on `/v1/admission/assessment/*`, returns OTP in HTTP JSON, frontend queries ghost Supabase tables                                                 | Abandoned pre-Prisma exam module still mounted                                     | Unauthorized exam access/tampering + 100% broken portal                      | Decommission or rebuild against `schema.prisma` with strict RBAC                                   | Unauthorized attempt access 403 test             |
| **BUG-11** | **HIGH**     | Mobile Wizard                 | `wizard.tsx`, `WizardStep4Academics.tsx`, `useSubmitApplication.ts`, `admission.service.ts`                                                                       | `400-405`, `85`, `30-46`, `144-150`              | Mobile drops `academic_year_grade_id`/`grade_applied_for` & sends `'org_main'`/`'ay_current'`; backend picks first active grade                                       | Unwired Step 4 props + fallback `findFirst`                                        | Mobile applicants silently enrolled in wrong grade (e.g. Nursery)            | Wire real `academic_year_grade_id` UUIDs; remove `findFirst` grade fallback                        | Mobile wizard payload & grade persistence test   |
| **BUG-12** | **HIGH**     | Lead Conversion               | `lead.lifecycle.service.ts`, `schema.prisma`                                                                                                                      | `123-224`, `196,224`                             | Concurrent `/convert` creates duplicate apps; `rejected` leads can convert                                                                                            | `schema.prisma` lacks `@unique(lead_id)`; missing stage check                      | Twin applications split documents & fees                                     | Row-lock `leads` in `$transaction`, block `rejected` leads, add `@unique`                          | Concurrent `Promise.all` `/convert` test         |
| **BUG-13** | **HIGH**     | Web Offer / Routing           | `ParentAdmissionStatusPage.tsx`, `Workspace/index.tsx`, `route_registry.tsx`                                                                                      | `101`, `16-22`, `1152-1207`                      | Web "Accept Offer" hits staff `/decision` (403); `/offers`, `/merit`, `/reports`, `/settings` shadow into `ReceptionistDashboard`                                     | Reused admin decision endpoint; `WorkspaceDashboard` checks `enquiry.create` first | Parents cannot accept offers; staff cannot open Offer/Merit/Reports/Settings | Add parent offer-accept endpoint; mount dedicated workspace pages directly                         | Parent accept offer & staff route render tests   |
| **BUG-14** | **HIGH**     | Web Wizard / Docs             | `ApplicationWizardPage.tsx`, `ParentReviewSubmitStep.tsx`                                                                                                         | `240-252,417-440`, `41-52`                       | Stale closure rejects first Submit click; page refresh drops `selectedFiles` blocking submit; post-submit edits not locked                                            | Async `setFormData` + same-tick `onSubmit()`; local-only `File` refs               | Parents blocked on submit & reload; post-submit tampering                    | Pass consent payload directly; persist draft+docs early; lock post-submit `PATCH`                  | Wizard refresh & single-click submit E2E test    |
| **BUG-15** | **HIGH**     | Web & Mobile Decisions / Docs | `Mobile status.tsx`, `Mobile DocumentStatusCard.tsx`, `Mobile [id]/decision.tsx`                                                                                  | `155,349`, `27-30`, `115`                        | Mobile `status.tsx` marks `marks_obtained === null` as Completed; misses `resubmission_requested`; `[id]/decision` has no Accept/Download UI                          | `null !== undefined` check; missing enum handling; read-only card                  | False-completed exams; parents can't resubmit docs or accept offers          | Fix `!= null` & `verify_status === 'resubmission_requested'`; add offer actions                    | Mobile status & decision unit/UI tests           |
| **BUG-16** | **HIGH**     | Legacy CRM SQLi               | `AdmissionCRMTransactionService.ts`                                                                                                                               | `15-53`                                          | Interpolates IDs into raw SQL string sent to `exec_transaction_queries`                                                                                               | Legacy pre-Prisma transaction helper                                               | SQL injection risk + runtime failure on ghost tables                         | Replace with parameterized `prisma.$transaction`                                                   | Parameterized conversion test                    |
| **BUG-17** | **MEDIUM**   | Web Navigation                | `AdmissionDecisionPage.tsx`, `SchoolOperationsWorkspace.tsx`, `ParentDocumentCenterPage.tsx`                                                                      | `491`, `345,377`, `78-83,130`                    | Wrong `/app/admissions/${id}` link; `/students/promotion` 404; `?appId=` missed & `studentId` passed as `appId`                                                       | Typo / mismatched query param keys                                                 | Staff kicked to dashboard; broken doc center deep-links                      | Fix URLs to `/app/admissions/application/${id}` & read `appId`                                     | Web navigation & deep-link tests                 |
| **BUG-18** | **MEDIUM**   | Validation / Enums            | `WizardStep6Fee.tsx`, `ApplicationWizardPage.tsx`, `verify-document.dto.ts`, `ScheduleVisitModal.tsx`, `RecordDecisionModal.tsx`, `CollectAdmissionFeeDialog.tsx` | `75`, `81`, `5-6`, `42-48`, `114-128`, `133-149` | Invalid `'netbanking'`/`'ONLINE'` payment modes; optional rejection remarks; past visit/expiry dates allowed; missing UPI/card checks                                 | Client enums & Zod DTOs out of sync with `schema.prisma`                           | 400 enum failures & incomplete audit/payment records                         | Align payment enums, add `.superRefine()` conditional rules                                        | Zod DTO & modal validation unit tests            |
| **BUG-19** | **MEDIUM**   | API / Idempotency             | `idempotency.middleware.ts`, `shared/api/admission.api.ts`, `AdmissionDecisionPage.tsx`                                                                           | `8-76`, `611,708`, `73`                          | Idempotency queries ghost `request_tracking` & fails open; unused `verifyDocument`/`collectFee` wrong URLs; `limit` vs `pageSize` mismatch                            | Incomplete Stage-1 cleanup                                                         | Duplicate submissions & silent 20-row cap                                    | Build Prisma/Redis tenant-scoped idempotency; fix `pageSize` & remove dead mutations               | Idempotency replay & pagination tests            |
| **BUG-20** | **MEDIUM**   | DB Migrations                 | `02_enums.sql`, `04_tables.sql`, `07_triggers.sql`, `08_rls.sql`                                                                                                  | `329`, `40,1283`, `194`, `1-15`                  | SQL syntax errors & stray `Create` token abort triggers; zero SQL RLS policies for admission tables                                                                   | Manual dashboard edits diverged from SQL scripts                                   | Fresh DB bootstrap fails; DB lacks defense-in-depth RLS                      | Repair SQL scripts, add Prisma migrations, wire `withRlsContext`                                   | Fresh DB bootstrap & RLS isolation test          |
| **BUG-21** | **LOW**      | UX / Mock Data                | `FrontOfficeExecutiveDashboard.tsx`, `ParentInstructionsStep.tsx`, `ParentFeePaymentStep.tsx`, `ParentReadOnlyApplicationView.tsx`, `CounselorDashboard.tsx`      | `199-240`, `79`, `92,120`, `168`, `41,97`        | Hardcoded ₹500/₹750/₹1200 fees, `'Aarav Sharma'`/`'4321'`/`'2025-26'` fallbacks, fabricated funnel math, unassigned leads in `myLeads`                                | Demo placeholders left in components                                               | Confusing fee amounts & misleading analytics                                 | Bind all labels/metrics to live config/API responses                                               | Snapshot/render tests with empty API data        |

---

## 22. Critical Security Findings

Summary of immediate security blockers (`BUG-01`–`BUG-10`, `BUG-16`):

1. **Broken RBAC Privilege Escalation (`BUG-01`)**: Parents can perform staff lead management, assessment scoring, config writes, and application approval.
2. **Unauthenticated Account Takeover (`BUG-02`)**: `POST /v1/admission/public-apply` resets passwords of existing accounts matching `email`.
3. **Authentication OTP Bypass (`BUG-03`)**: `POST /v1/admission/verify-otp` accepts any 6 digits.
4. **Arbitrary Storage Read & Open Redirect (`BUG-04`)**: Client-supplied `dto.file_path` signed without bucket/org prefix validation.
5. **Cross-Tenant IDORs (`BUG-05`, `BUG-06`)**: Missing `org_id` filters on duplicate checks, bulk lead assignment, lead status/assign, application update/delete/status, and `GET /:id/timeline`.
6. **Payment Settlement Bypass (`BUG-07`)**: `STUDENT` can call staff payment endpoint (`FEES_VIEW`); `PARENT` self-marks fees `'paid'` without Razorpay verification.
7. **Unverified Approval & Assessment Bypass (`BUG-08`)**: Approvals succeed with 0 documents or `rejected` documents, and `rejected -> approved` is permitted.
8. **Legacy Unprotected Endpoints (`BUG-10`, `BUG-16`)**: `assessmentRouter` & `/offer/accept|reject` lack RBAC/ABAC; `AdmissionCRMTransactionService` interpolates SQL strings.

---

## 23. Proposed Target Architecture

```mermaid
flowchart LR
    subgraph Clients
        Web["Web Portal (Parent & Front Office)"]
        Mob["Mobile App (Parent)"]
    end
    subgraph Gateway["API Gateway & Security Layer"]
        Auth["JWT Auth + Verified OTP + Rate Limit"]
        Tenant["Strict Tenant & Branch Context"]
        RBAC["Role-Segregated RBAC + Resource ABAC"]
    end
    subgraph Core["Canonical Prisma Services (apps/backend)"]
        CRM["Lead & Counselling Service"]
        App["Application & Draft State Machine"]
        Doc["Document Vault + AV + Prefix-Locked Signed URLs"]
        Eval["Screening, Assessment & Interview Service"]
        Dec["Tiered Approval & Decision Service"]
        Offer["Offer Template + Puppeteer PDF Pool + Private Storage"]
        Pay["Razorpay Order + Webhook Verification"]
        Notif["Outbox Notification Dispatcher (Email/SMS/Push)"]
    end
    Clients --> Gateway --> Core --> PG[("PostgreSQL + RLS + Audit Log")]
    Offer --> OfferBucket[("Private Bucket: offer-letters")]
    Doc --> DocBucket[("Private Bucket: admission-documents")]
```

### Target Application State Machine

```mermaid
stateDiagram-v2
    [*] --> draft: "Create Application"
    draft --> submitted: "Submit (Required Fields + Mandatory Docs + Consent)"
    submitted --> documents_pending: "Request Resubmission"
    documents_pending --> submitted: "Parent Resubmits Docs"
    submitted --> under_review: "All Mandatory Docs Verified"
    under_review --> assessment_pending: "Assessment / Interview Required"
    assessment_pending --> under_review: "Assessment & Interview Recorded"
    under_review --> waitlisted: "Committee Waitlist"
    waitlisted --> under_review: "Waitlist Promoted"
    under_review --> approved: "Authorized Approver (Docs Verified + Eval Passed)"
    under_review --> rejected: "Authorized Approver (Reason Required)"
    approved --> offer_generated: "Generate PDF Offer Letter"
    offer_generated --> offer_issued: "Issue & Dispatch Offer"
    offer_issued --> offer_accepted: "Parent Accepts Offer (Before Expiry)"
    offer_issued --> offer_declined: "Parent Declines Offer"
    offer_issued --> offer_expired: "Expiry Cron"
    offer_accepted --> enrolled: "Fee Verified & Student Provisioned"
    draft --> withdrawn: "Parent Withdraws"
    submitted --> withdrawn: "Parent Withdraws"
    rejected --> [*]
    withdrawn --> [*]
    enrolled --> [*]
```

### Target Offer Letter Generation & Delivery Sequence

```mermaid
sequenceDiagram
    actor Officer as "Authorized Approver / Officer"
    participant API as "OfferController + OfferService"
    participant PDF as "Puppeteer PDF Pool"
    participant Store as "Supabase Storage (offer-letters)"
    participant Outbox as "Notification Outbox (Email/SMS/In-App)"
    actor Parent as "Parent Portal / Mobile"

    Officer->>API: "POST /v1/applications/:id/offer/generate"
    API->>API: "Verify app.status == approved & docs verified & RBAC/org_id"
    API->>PDF: "Render HTML template + signatory + offer_ref + expiry"
    PDF-->>API: "PDF Buffer + SHA-256 Checksum"
    API->>Store: "Upload org_id/app_id/offers/v{n}.pdf (private)"
    API->>API: "Tx: Insert admission_offer_letters (v{n}, generated)"
    Officer->>API: "POST /v1/applications/:id/offer/issue"
    API->>Outbox: "Tx: Update status=issued + Enqueue Email/SMS/In-App"
    Outbox-->>Parent: "Deliver notification + portal deep-link"
    Parent->>API: "GET /v1/applications/:id/offer/download"
    API->>API: "Verify parent ownership + org_id + version active"
    API->>Store: "Create 300s Signed URL"
    API-->>Parent: "Short-lived Signed URL + log accessed_at"
```

---

## 24. Database Correction Plan

_(Subject to explicit approval to lift the Stage-1 schema freeze in `.agents/AGENTS.md`:)_

1. **Reconcile Prisma & SQL Drift**: Add `@unique` to `admissions_applications.lead_id` in `schema.prisma` (matching `ux_admissions_applications_lead_id`); fix `02_enums.sql`, `04_tables.sql`, and `07_triggers.sql:194`; establish `prisma/migrations/`.
2. **Extend Enums & Core Columns**:
   - Add `draft`, `offered`, `offer_accepted`, `offer_declined`, `enrolled` to `application_status`.
   - Add `academic_year_grade_id` directly on `admissions_applications`; add `branch_id` + `branches` table if multi-branch isolation is required.
   - Replace unsafe `onDelete: Cascade` on `academic_years -> admissions_applications` and `admissions_applications -> admission_fee_payments / admission_decisions` with `Restrict` + soft-delete (`deleted_at`).
3. **Add Missing Domain Tables**:
   - `admission_offer_templates` (`template_id`, `org_id`, `name`, `html_body`, `version`, `is_active`).
   - `admission_offer_letters` (`offer_id`, `application_id`, `template_id`, `offer_number` unique, `version`, `storage_path`, `sha256_hash`, `status` [`generated`, `issued`, `superseded`, `revoked`, `accepted`, `declined`, `expired`], `issued_at`, `issued_by`, `expiry_date`, `accepted_at`, `accessed_at`).
   - `admission_interviews` (decoupled from 1:1 `application_assessments` so exam + interview co-exist).
   - `admission_document_versions` (immutable audit trail on re-upload).
   - `admission_decision_history` & `notification_deliveries` (channel, status, provider_id, attempts, error).
   - `idempotency_keys` (`org_id`, `user_id`, `route`, `key`, `response_status`, `response_body`, `expires_at`).
4. **Indexes & RLS**: Add indexes on `leads(org_id, stage)`, `leads(contact_phone)`, `leads(contact_email)`, `admissions_applications(created_by)`, `admission_fee_payments(payment_status, transaction_reference)`. Add SQL RLS policies on all admission/lead tables and wire `withRlsContext` (`rlsContext.ts`) in request middleware.

---

## 25. API Correction Plan

1. **Decommission Legacy Ghost Routes**: Remove/unmount `modules/admission/` routes querying non-existent Supabase tables (`crm.routes.ts` followups/visitors/leads, `document.routes.ts`, `evaluation.routes.ts`, `assessment.routes.ts`, `enrollment.routes.ts`, `DraftService`) and `compatibility/`.
2. **Fix Auth & RBAC**:
   - Separate `PARENT` (`admission.view_own`, `admission.application.create`, `admission.application.update_own`, `admission.offer.respond_own`) from staff permissions in `SessionService` and remove `APPLICATION_VIEW` expansion in `rbac.middleware.ts:260`.
   - Implement real hashed OTP persistence + `/resend-otp`; reject existing email on `public-apply` (`409`).
3. **Enforce Tenant & Ownership ABAC**: Lock `org_id` to `req.tenantOrgId` across all services/repositories; enforce `assigned_counsellor_id` scoping for `COUNSELLOR`; fix `getTimeline`, `update`, `delete`, `updateStatus`, `bulkAssignCounselor`, `findDuplicates`, and `upsertAssessmentConfig`.
4. **Canonical Offer & Payment Endpoints**:
   - Add `/v1/applications/:id/offer/{generate,issue,reissue,revoke,download,respond}` under strict RBAC/ABAC.
   - Remove MVP auto-paid simulation on `POST /v1/applications/:id/payment`; integrate Razorpay order creation + cryptographic verification for admission fees.
5. **Validation & Idempotency**: Replace `request_tracking` middleware with tenant-scoped DB/Redis idempotency; add conditional `.superRefine()` rules on `verify-document.dto.ts`, `record-decision.dto.ts`, `create-lead.dto.ts`, and `lead-visit` DTOs; reject client `status` on `POST /v1/applications`.

---

## 26. Frontend Correction Plan

1. **Fix Web Routing (`route_registry.tsx` & `Workspace/index.tsx`)**: Unshadow `/app/admissions/{merit,offers,merit/offers,reports,settings}` from `ReceptionistDashboard`; fix `/app/admissions/application/${id}` link in `AdmissionDecisionPage.tsx:491`; remove broken legacy `TestPortal` / `InstructionsPage` / `MonitoringDashboard` routes until rebuilt; clean up unrouted `src/features/admissions/` & duplicate pages.
2. **Fix Web & Mobile Wizards**:
   - Web: Fix `ParentReviewSubmitStep` stale closure + unchecked default consent; create draft early so Step 5 uploads directly to backend (surviving refresh); pass `country` and reconcile `parent_occupation`.
   - Mobile: Pass `academicYears` & genuine `academic_year_grade_id` UUIDs in `WizardStep4Academics`; enforce distinct mandatory docs in Step 5; align `student_last_name` & payment mode enums (`upi | card | bank_transfer | cash`).
3. **Wire Real Payments & Offer Acceptance**: Replace fake settlement in Web & Mobile with Razorpay checkout; wire Web `acceptOffer` and Mobile `[id]/decision.tsx` to `/v1/applications/:id/offer/respond` + Offer PDF download.
4. **Fix Status & Doc UX**: Fix Mobile `status.tsx` `marks_obtained != null`, `'waived'` fee check, and `verify_status === 'resubmission_requested'`; read `?appId=` in `ParentDocumentCenterPage.tsx`; remove hardcoded ₹500/₹750/₹1200/Aarav Sharma placeholders.

---

## 27. Admission Remediation Roadmap

- **M0 — Audit Reconciliation & Freeze Gate**: Confirm multi-branch requirements (`branch_id`), approve schema changes (`offer_letters`, `interviews`, `draft` status, `idempotency_keys`), and freeze legacy `modules/admission/` decommissioning.
- **M1 — Database & Migration Hardening**: Fix SQL script syntax/triggers (`02_enums`, `04_tables`, `07_triggers`), add `@unique(lead_id)`, create `offer_*`/`interview`/`document_versions`/`idempotency_keys` tables, add indexes & RLS policies.
- **M2 — Auth, OTP & Public Registration Security**: Fix `PublicApplicationService.apply` takeover, implement real OTP storage/expiry/resend, enforce explicit `org_id` on public routes.
- **M3 — RBAC/ABAC & Tenant Isolation**: Fix `SessionService` & `rbac.middleware.ts:260`, enforce `org_id` across all Lead/Enquiry/Application/Assessment/Document repos, enforce `COUNSELLOR` ownership.
- **M4 — Enquiry, Lead & Counselling Corrections**: Fix `PATCH /leads/:id` bypass, atomic lead conversion lock, visit Zod DTOs, and `CounselorDashboard` queue isolation.
- **M5 — Application Draft, Wizard & Submission**: Add `draft` state, early draft persistence on Web/Mobile, fix Mobile `WizardStep4Academics` grade UUIDs, fix Web stale closure, enforce mandatory docs on submit.
- **M6 — Document Vault & Verification**: Remove `dto.file_path` injection, add prefix-locked signed URLs, versioning, post-approval lock, native mobile 0-byte/MIME checks, and `resubmission_requested` UX.
- **M7 — Screening, Assessment & Interviews**: Fix doc-verification gate (`verified >= mandatory`), decouple `admission_interviews` from 1:1 `application_assessments`, replace broken `TestPortal`.
- **M8 — Admission Approval & State Machine**: Enforce `ALLOWED_APPLICATION_STATUS_TRANSITIONS`, block `rejected -> approved`, add optimistic concurrency lock + decision history, restrict approval RBAC.
- **M9 — Offer Letter Generation & Validation**: Build `admission_offer_templates` + Puppeteer PDF pool + SHA-256 checksum + private `offer-letters` bucket + reissue/revocation.
- **M10 — Offer Letter Delivery, Parent Acceptance & Fee Gateway**: Integrate outbox email/SMS/in-app delivery tracking, secure signed-URL download, parent accept/decline UI on Web & Mobile, and Razorpay verification for admission fees.
- **M11 — Web Routing & Dead Code Cleanup**: Fix `WorkspaceDashboard` route shadowing, `AdmissionDecisionPage` link, remove unused legacy pages & broken RTK mutations.
- **M12 — E2E Regression & CI Gate**: Wire backend unit/integration tests, Web Playwright E2E, and Mobile Jest suites into `.github/workflows/ci.yml` as mandatory PR gates.

---

## 28. E2E Testing Strategy

Implement an automated Playwright + Supertest E2E suite covering the 20-step happy path (Public Enquiry -> Lead -> Counsellor Assign -> Counselling Activity -> Parent Draft -> Mandatory Docs -> Staff Verify -> Submit -> Screening -> Eligibility -> Interview Schedule & Result -> Review -> Principal Approve -> Offer PDF Generate -> Validate -> Issue -> Notification -> Parent Download & Accept) **plus** negative & concurrency matrices:

- **Security/ABAC Matrix**: `PARENT` calling `/v1/leads`, `/decision`, `/assessment`, `/timeline` -> `403`; Cross-org `ADMIN` calling `PATCH/DELETE /applications/:id` or `bulk-assign` -> `403/404`; `dto.file_path` injection -> `400`; `public-apply` existing email -> `409`.
- **State/Concurrency Matrix**: Parallel `POST /leads/:id/convert` -> 1 app created; parallel `POST /applications/:id/decision` -> optimistic lock `409`; approve with 0/rejected docs -> `422`; offer gen on `rejected` app -> `409`; post-approval `PATCH` -> `409`.
- **Failure Resilience Matrix**: DB failure during doc upload cleans storage; Puppeteer failure leaves no orphaned issued offer; notification outage queues retry without rolling back committed offer.

---

## 29. Production Readiness Checklist

- [ ] `SessionService` & `rbac.middleware.ts` role segregation verified with zero `PARENT` staff-permission leakage.
- [ ] `PublicApplicationService.apply` takeover & `AuthService.verifyOtp` bypass resolved.
- [ ] Zero cross-tenant `org_id` / cross-user IDORs across all admission & lead repositories (verified by automated negative tests).
- [ ] Razorpay order + HMAC verification wired for all parent admission fee payments (zero MVP auto-paid simulation).
- [ ] State machine enforces `draft -> submitted -> under_review -> approved -> offer_generated -> offer_issued -> offer_accepted -> enrolled` with zero `rejected -> approved` bypasses.
- [ ] Offer letter PDF generation, private storage, versioning, reissue, delivery tracking, and parent download/acceptance live on both Web and Mobile.
- [ ] Mobile Wizard binds real `academic_year_grade_id` UUIDs; Web `WorkspaceDashboard` route shadowing fixed.
- [ ] `.github/workflows/ci.yml` runs all backend, web, and mobile admission tests cleanly on every PR.

---

## 30. Final Enterprise Readiness Assessment

| Dimension                                 | Current Rating         | Assessment                                                                                                                                          |
| ----------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Enquiry & Lead CRM**                    | **5 / 10**             | Core CRUD works, but cross-tenant `org_id` leaks, `PARENT` RBAC escalation, and missing counsellor ABAC block enterprise use.                       |
| **Application & Documents**               | **4 / 10**             | Stage-1 uploads have magic-byte checks, but `file_path` IDOR, missing `draft` state, post-submit mutability, and Mobile wrong-grade bug are severe. |
| **Screening, Interview & Approval**       | **3 / 10**             | No interview DB model, broken `TestPortal`, `0-doc` approval bypass, and `rejected -> approved` state bypass.                                       |
| **Offer Letter Generation & Delivery**    | **1 / 10**             | No DB schema, no PDF generation, stubbed `sendOffer`, shadowed Web `/offers` route, `403` parent accept, and missing Mobile UI.                     |
| **Security (Auth, RBAC, ABAC, Payments)** | **2 / 10**             | Multiple Critical vulnerabilities (`BUG-01`–`BUG-10`) including OTP bypass, account takeover, cross-tenant IDORs, and self-settled fees.            |
| **Automated Test & CI Coverage**          | **3 / 10**             | Unit/integration tests exist in backend/mobile, but zero Web E2E tests and zero admission tests executed in CI.                                     |
| **Overall Enterprise Readiness**          | **Not Ready (3 / 10)** | **Requires completing M0–M12 before multi-tenant enterprise production rollout.**                                                                   |
