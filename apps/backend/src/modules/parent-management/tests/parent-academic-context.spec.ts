import assert from 'assert';
import prisma from '../../../lib/prismaClient';
import {
  ParentPortalService,
  selectChildCurrentEnrollment,
} from '../services/parent-portal.service';
import { ParentPortalRepository } from '../repositories/parent-portal.repository';

async function runTests() {
  console.log('--- Running Parent Dashboard Academic Year Consistency Spec ---');

  const orgId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const childAId = '33333333-3333-4333-8333-333333333331';
  const childBId = '33333333-3333-4333-8333-333333333332';
  const ay2026Id = '44444444-4444-4444-8444-444444442026';
  const ay2028Id = '44444444-4444-4444-8444-444444442028';
  const ayg2026Id = '55555555-5555-4555-8555-555555552026';
  const ayg2028Id = '55555555-5555-4555-8555-555555552028';
  const secAId = '66666666-6666-4666-8666-666666666601';
  const secBId = '66666666-6666-4666-8666-666666666602';

  // 1. selectChildCurrentEnrollment ignores historical/inactive enrollments
  assert.strictEqual(
    selectChildCurrentEnrollment([
      {
        enrollment_id: 'e-old',
        academic_year_id: ay2026Id,
        academic_year_name: '2025-2026',
        academic_year_status: 'closed',
        academic_year_grade_id: ayg2026Id,
        grade_id: 'g-0',
        grade_code: 'KG',
        grade_name: 'KG',
        grade_board: 'State Board',
        section_id: secAId,
        section_name: 'A',
        section_room_no: null,
        class_teacher_staff_id: null,
        class_teacher_name: null,
        class_teacher_email: null,
        class_teacher_designation: null,
        roll_number: null,
        enrollment_status: 'completed',
        enrollment_date: '2025-06-01',
        created_at: '2025-06-01T00:00:00Z',
      },
    ]),
    null,
    'Historical completed enrollment must not be treated as active current enrollment',
  );
  console.log('✓ Test 1 passed: Historical/inactive enrollment excluded');

  // 2. buildStudentAcademicContext flags multiple active enrollments cleanly
  const enr2026: any = {
    enrollment_id: 'e-2026',
    enrollment_status: 'active',
    academic_year_id: ay2026Id,
    academic_year_name: '2026-2027',
    academic_year_status: 'teaching',
    academic_year_grade_id: ayg2026Id,
    grade_id: 'g-1',
    grade_name: 'Grade 1',
    section_id: secAId,
    section_name: 'A',
  };
  const ctxMulti = ParentPortalService.buildStudentAcademicContext(
    childAId,
    orgId,
    [enr2026, { ...enr2026, enrollment_id: 'e-extra', academic_year_id: ay2028Id }],
    enr2026,
  );
  assert.strictEqual(ctxMulti.has_multiple_active_enrollments, true);
  assert.strictEqual(ctxMulti.academic_year_id, ay2026Id);
  console.log('✓ Test 2 passed: Multiple active enrollments flagged deterministically');

  // 3. End-to-end invariant: Dashboard Header, Overview, Timetable, Curriculum, Calendar all use child's enrolled academicYearId
  const origGetOrgMeta = ParentPortalRepository.getOrganizationMeta;
  const origGetCurrentAY = ParentPortalRepository.getCurrentAcademicYear;
  const origResolveParents = ParentPortalRepository.resolveAuthorizedParentRecords;
  const origFindChildren = ParentPortalRepository.findAuthorizedChildren;
  const origFindTimetable = ParentPortalRepository.findChildTimetable;
  const origFindSubjects = ParentPortalRepository.findChildSubjects;
  const origFindCurriculum = ParentPortalRepository.findChildCurriculum;
  const origFindResources = ParentPortalRepository.findChildResources;
  const origFindCalendar = ParentPortalRepository.findChildCalendar;
  const origNotifCount = prisma.notifications.count;

  try {
    (prisma.notifications as any).count = async () => 2;
    ParentPortalRepository.getOrganizationMeta = async () => ({
      org_id: orgId,
      org_name: 'Greenwood School, Delhi',
      board_affiliation: 'State Board',
      logo_url: null,
    });
    // School globally has 2028-2029 as latest open year!
    ParentPortalRepository.getCurrentAcademicYear = async () => ({
      academic_year_id: ay2028Id,
      academic_year_name: '2028-2029',
      status: 'open',
      start_date: '2028-06-01',
      end_date: '2029-05-31',
    });
    ParentPortalRepository.resolveAuthorizedParentRecords = async () => [
      {
        parent_id: 'p-1',
        user_id: userId,
        first_name: 'Praharsh',
        last_name: 'Madasu',
        email: 'p@example.com',
        phone: '9999999999',
      },
    ];
    ParentPortalRepository.findAuthorizedChildren = async () => [
      {
        student_id: childAId,
        org_id: orgId,
        application_id: 'app-a',
        user_id: null,
        avatar_url: null,
        admission_no: 'GWS_2026_000001',
        first_name: 'Hari',
        last_name: 'madasu',
        full_name: 'Hari madasu',
        dob: '2019-05-10',
        gender: 'male',
        admission_date: '2026-06-01',
        student_status: 'active',
        relationship: 'father',
        is_primary_contact: true,
        enrollments: [
          {
            ...enr2026,
            grade_code: 'G1',
            grade_board: 'State Board',
            section_room_no: '101',
            class_teacher_staff_id: 'st-1',
            class_teacher_name: 'Onveer Walla',
            class_teacher_email: 'onveer@example.com',
            class_teacher_designation: 'Class Teacher',
            roll_number: '1',
            enrollment_date: '2026-06-01',
            created_at: '2026-06-01T00:00:00Z',
          },
        ],
      },
      {
        student_id: childBId,
        org_id: orgId,
        application_id: 'app-b',
        user_id: null,
        avatar_url: null,
        admission_no: 'GWS_2028_000002',
        first_name: 'Riya',
        last_name: 'madasu',
        full_name: 'Riya madasu',
        dob: '2022-05-10',
        gender: 'female',
        admission_date: '2028-06-01',
        student_status: 'active',
        relationship: 'father',
        is_primary_contact: true,
        enrollments: [
          {
            enrollment_id: 'e-2028',
            enrollment_status: 'active',
            academic_year_id: ay2028Id,
            academic_year_name: '2028-2029',
            academic_year_status: 'open',
            academic_year_grade_id: ayg2028Id,
            grade_id: 'g-2',
            grade_code: 'G2',
            grade_name: 'Grade 2',
            grade_board: 'State Board',
            section_id: secBId,
            section_name: 'B',
            section_room_no: '201',
            class_teacher_staff_id: null,
            class_teacher_name: null,
            class_teacher_email: null,
            class_teacher_designation: null,
            roll_number: '2',
            enrollment_date: '2028-06-01',
            created_at: '2028-06-01T00:00:00Z',
          },
        ],
      },
    ];

    const capturedCalls: Record<string, string[]> = {
      timetable: [],
      curriculum: [],
      calendar: [],
    };

    ParentPortalRepository.findChildTimetable = async (_o, ayId) => {
      capturedCalls.timetable.push(ayId);
      return {
        publishedVersion: null,
        bellPeriods: [],
        workingWeekdays: [],
        entries: [],
        coTeachersBySlotKey: new Map(),
      };
    };
    ParentPortalRepository.findChildSubjects = async () => [];
    ParentPortalRepository.findChildCurriculum = async (_o, aygId) => {
      capturedCalls.curriculum.push(aygId);
      return [];
    };
    ParentPortalRepository.findChildResources = async () => ({ items: [], total: 0 });
    ParentPortalRepository.findChildCalendar = async (_o, ayId) => {
      capturedCalls.calendar.push(ayId);
      return { is_published: false, calendar: null, working_days: [], terms: [], entries: [] };
    };

    // Scenario A: Select Child A (enrolled in 2026-2027 despite school global year being 2028-2029)
    const dashA = await ParentPortalService.getDashboardOverview(
      orgId,
      userId,
      'p@example.com',
      childAId,
    );
    assert.strictEqual(dashA.current_academic_year?.academic_year_id, ay2026Id);
    assert.strictEqual(dashA.current_academic_year?.academic_year_name, '2026-2027');
    assert.strictEqual(dashA.student_academic_context?.academic_year_id, ay2026Id);
    assert.strictEqual(
      dashA.selected_child_academic?.child.current_enrollment?.academic_year_id,
      ay2026Id,
    );
    assert.strictEqual(capturedCalls.timetable[0], ay2026Id);
    assert.strictEqual(capturedCalls.curriculum[0], ayg2026Id);
    assert.strictEqual(capturedCalls.calendar[0], ay2026Id);
    console.log('✓ Test 3 passed: Child A uses 2026-2027 across Header, Overview & all widgets');

    // Scenario B/C: Switch to Child B (enrolled in 2028-2029)
    const dashB = await ParentPortalService.getDashboardOverview(
      orgId,
      userId,
      'p@example.com',
      childBId,
    );
    assert.strictEqual(dashB.current_academic_year?.academic_year_id, ay2028Id);
    assert.strictEqual(dashB.current_academic_year?.academic_year_name, '2028-2029');
    assert.strictEqual(dashB.student_academic_context?.academic_year_id, ay2028Id);
    assert.strictEqual(capturedCalls.timetable[1], ay2028Id);
    assert.strictEqual(capturedCalls.curriculum[1], ayg2028Id);
    assert.strictEqual(capturedCalls.calendar[1], ay2028Id);
    console.log('✓ Test 4 passed: Switching to Child B updates all widgets to 2028-2029');

    // Scenario F: Child with NO active enrollment never falls back to 2028-2029
    ParentPortalRepository.findAuthorizedChildren = async () => [
      {
        student_id: childAId,
        org_id: orgId,
        application_id: 'app-a',
        user_id: null,
        avatar_url: null,
        admission_no: 'GWS_2026_000001',
        first_name: 'Hari',
        last_name: 'madasu',
        full_name: 'Hari madasu',
        dob: null,
        gender: null,
        admission_date: null,
        student_status: 'inactive',
        relationship: 'father',
        is_primary_contact: true,
        enrollments: [],
      },
    ];
    const dashNone = await ParentPortalService.getDashboardOverview(
      orgId,
      userId,
      'p@example.com',
      childAId,
    );
    assert.strictEqual(dashNone.current_academic_year, null);
    assert.strictEqual(dashNone.student_academic_context?.has_active_enrollment, false);
    console.log('✓ Test 5 passed: No active enrollment returns null year (no global fallback)');
  } finally {
    ParentPortalRepository.getOrganizationMeta = origGetOrgMeta;
    ParentPortalRepository.getCurrentAcademicYear = origGetCurrentAY;
    ParentPortalRepository.resolveAuthorizedParentRecords = origResolveParents;
    ParentPortalRepository.findAuthorizedChildren = origFindChildren;
    ParentPortalRepository.findChildTimetable = origFindTimetable;
    ParentPortalRepository.findChildSubjects = origFindSubjects;
    ParentPortalRepository.findChildCurriculum = origFindCurriculum;
    ParentPortalRepository.findChildResources = origFindResources;
    ParentPortalRepository.findChildCalendar = origFindCalendar;
    (prisma.notifications as any).count = origNotifCount;
  }

  console.log('ALL PARENT ACADEMIC YEAR CONSISTENCY TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Parent academic year consistency spec failed:', err);
  process.exit(1);
});
