# Parent Dashboard Academic Year Consistency — Root Cause & Fix Report

## 1. Original Inconsistency

For **Hari madasu** (`Grade 1 - A`, Greenwood School, Delhi):

- **Dashboard Header** displayed: `AY 2028-2029`
- **Academic Overview** displayed: `2026-2027`

## 2. Exact Source of Both Values

- **Source of `2028-2029` (Dashboard Header)**:
  - `ParentPortalRepository.getCurrentAcademicYear(orgId)` (`apps/backend/src/modules/parent-management/repositories/parent-portal.repository.ts`) queried `academic_years WHERE org_id = $1` ordered by `status IN ('teaching', 'open')`, `start_date DESC LIMIT 1`, returning the school's globally latest active/open academic year (`2028-2029`).
  - `ParentPortalService.getDashboardOverview` returned that global year as `overview.current_academic_year`, and `ParentDashboard.tsx` rendered `AY {overview.current_academic_year.academic_year_name}` in the header.
- **Source of `2026-2027` (Academic Overview)**:
  - `ParentPortalRepository.findAuthorizedChildren` joined `student_enrollments` → `academic_year_grades` → `academic_years` for Hari madasu's active enrolment (`2026-2027`, `Grade 1 - A`), which `ParentDashboard.tsx` rendered inside the Academic Overview card (`selectedAcademic.child.current_enrollment?.academic_year_name`).

## 3. Authoritative Enrolled Academic Year

- A student's authoritative academic context is determined strictly by their active record in `student_enrollments` (`status = 'active'`) joined to `academic_year_grades` → `academic_years` and `grades`/`sections` — **not** by the school's globally latest `academic_years` row.

## 4. Fixes Implemented

1. **Single Authoritative Context (`apps/backend/src/modules/parent-management/services/parent-portal.service.ts`)**:
   - Added `StudentAcademicContext`, `buildStudentAcademicContext`, and `getStudentAcademicContext`.
   - Updated `selectChildCurrentEnrollment` so only `enrollment_status === 'active'` enrolments are selected (excluding historical/completed/withdrawn enrolments).
   - Updated `ParentPortalService.getDashboardOverview` so `current_academic_year` and `student_academic_context` are derived strictly from the selected child's active enrolment (`enr`) — returning `null` when no active enrolment exists rather than falling back to an unrelated school-wide year.
2. **Academic Context Endpoint (`parent-portal.controller.ts` & `parent-portal.routes.ts`)**:
   - Exposed `GET /v1/parent/children/:childId/academic-context` and `GET /v1/parent/students/:studentId/academic-context`.
3. **Web Dashboard & Cache Isolation (`ParentDashboard.tsx` & `parentPortal.api.ts`)**:
   - Updated Dashboard Header and Academic Overview to read from the selected child's authoritative enrolment / `student_academic_context`, never an unrelated global year.
   - Added `isSwitchingChild` loading guard while `isFetching` so a previous sibling's academic year never flashes during child switching.
   - Isolated RTK Query `providesTags` per `childId` (`OVERVIEW-${childId || 'default'}`).
4. **Mobile Consistency (`apps/mobile_app/src/api/academics.api.ts`)**:
   - Removed the hardcoded `'2026-2027'` fallback in `getReportCard`.

## 5. Security & Data Integrity

- Parent-child ownership (`assertAndResolveChild`) and `org_id` tenant isolation remain enforced on all endpoints.
- Zero DDL, migration, or historical data modifications were performed.

## 6. Verification Results

- Backend `tsc.cmd --noEmit`: **Passed** (`0`)
- Web `tsc.cmd --noEmit`: **Passed** (`0`)
- Mobile `tsc.cmd --noEmit`: **Passed** (`0`)
- `parent-academic-context.spec.ts` (mocked repositories): **5/5 tests passed**
- `parent.service.spec.ts`: **3/3 tests passed**
