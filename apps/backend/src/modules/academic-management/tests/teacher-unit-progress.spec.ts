import assert from 'assert';
import { TeacherContextRepository } from '../repositories/teacher-context.repository';
import { TeacherContextService } from '../services/teacher-context.service';
import { AcademicError } from '../errors/academic.errors';

const ORG_A_ID = '624efc1b-4144-43a4-90b8-552d945cbef7';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const STAFF_ID = '11111111-1111-4111-8111-111111111111';
const AY_ID = 'b2259d01-c883-4934-89f1-04bd90acc5f5';
const SECTION_A_ID = '22222222-2222-4222-8222-222222222222';
const AYGS_MATH_ID = '33333333-3333-4333-8333-333333333333';
const PLAN_ID = '44444444-4444-4444-8444-444444444444';
const UNIT_1_ID = '88888888-8888-4888-8888-888888888881';
const UNIT_2_ID = '88888888-8888-4888-8888-888888888882';

function buildMockAssignment() {
  return {
    faculty_assignment_id: '55555555-5555-4555-8555-555555555555',
    section_id: SECTION_A_ID,
    academic_year_grade_subject_id: AYGS_MATH_ID,
    staff_id: STAFF_ID,
    assignment_role: 'PRIMARY_TEACHER',
    sections: {
      section_id: SECTION_A_ID,
      section_name: 'A',
      academic_year_grades: {
        academic_year_id: AY_ID,
        academic_years: {
          academic_year_id: AY_ID,
          academic_year_name: '2026-2027',
          org_id: ORG_A_ID,
        },
        grades: {
          grade_id: '66666666-6666-4666-8666-666666666666',
          grade_name: 'Grade 6',
        },
      },
    },
    academic_year_grade_subjects: {
      academic_year_grade_subject_id: AYGS_MATH_ID,
      subjects: {
        subject_id: '77777777-7777-4777-8777-777777777777',
        subject_name: 'Mathematics',
        subject_code: 'MATH-6',
      },
    },
  };
}

function buildMockPlan() {
  return {
    curriculum_plan_id: PLAN_ID,
    org_id: ORG_A_ID,
    academic_year_grade_subject_id: AYGS_MATH_ID,
    plan_title: 'Grade 6 Mathematics Syllabus',
    version_number: 1,
    status: 'published',
    curriculum_plan_units: [
      {
        curriculum_unit_id: UNIT_1_ID,
        unit_code: 'U1',
        unit_title: 'Number Systems',
        unit_description: 'Whole numbers and integers',
        sequence_number: 1,
        planned_duration_periods: 10,
        planned_start_date: new Date('2026-06-01T00:00:00Z'),
        planned_end_date: new Date('2026-06-15T00:00:00Z'),
        updated_at: new Date('2026-06-01T00:00:00Z'),
        _count: { curriculum_learning_outcomes: 3 },
        lesson_plans: [
          {
            lesson_plan_id: '99999999-9999-4999-8999-999999999991',
            lesson_title: 'Intro to Integers',
            planned_date: new Date('2026-06-02T00:00:00Z'),
            sequence_number: 1,
          },
        ],
      },
      {
        curriculum_unit_id: UNIT_2_ID,
        unit_code: 'U2',
        unit_title: 'Fractions & Decimals',
        unit_description: null,
        sequence_number: 2,
        planned_duration_periods: 12,
        planned_start_date: null,
        planned_end_date: null,
        updated_at: new Date('2026-06-01T00:00:00Z'),
        _count: { curriculum_learning_outcomes: 4 },
        lesson_plans: [],
      },
    ],
  };
}

async function runTeacherUnitProgressTests() {
  console.log('\n===============================================================');
  console.log('  EDULYFE ERP — TEACHER UNIT PROGRESS MANAGEMENT TESTS');
  console.log('===============================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  PASS: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  FAIL: ${name}`);
      console.error(`    ${err?.message || err}`);
      failed++;
    }
  }

  const originalGetData = TeacherContextRepository.getTeacherUnitProgressData;
  const originalFindAuth = TeacherContextRepository.findAuthorizedUnitAssignment;
  const originalUpsert = TeacherContextRepository.upsertTeacherUnitProgress;
  const originalGetHistory = TeacherContextRepository.getTeacherUnitProgressHistory;

  try {
    await test('Authorized section & subject returns persisted unit progress and coverage', async () => {
      TeacherContextRepository.getTeacherUnitProgressData = (async () => ({
        assignments: [buildMockAssignment()],
        plans: [buildMockPlan()],
        progressRows: [
          {
            unit_progress_id: 'aaaaaaaa-1111-4111-8111-111111111111',
            curriculum_unit_id: UNIT_1_ID,
            section_id: SECTION_A_ID,
            status: 'COMPLETED',
            started_at: new Date('2026-06-01T09:00:00Z'),
            completed_at: new Date('2026-06-14T15:00:00Z'),
            teacher_remarks: 'Completed with revision quiz',
            updated_at: new Date('2026-06-14T15:00:00Z'),
          },
        ],
      })) as any;

      const result = await TeacherContextService.getTeacherUnitProgress(ORG_A_ID, STAFF_ID, {
        academicYearId: AY_ID,
        sectionId: SECTION_A_ID,
        academicYearGradeSubjectId: AYGS_MATH_ID,
      });

      assert.strictEqual(result.teacher_staff_id, STAFF_ID);
      assert.strictEqual(result.units.length, 2);
      assert.strictEqual(result.units[0].persisted_status, 'COMPLETED');
      assert.strictEqual(result.units[0].persisted_remarks, 'Completed with revision quiz');
      assert.strictEqual(result.units[1].persisted_status, 'NOT_STARTED');
      assert.strictEqual(result.summary.total_units, 2);
      assert.strictEqual(result.summary.completed_units, 1);
      assert.strictEqual(result.summary.not_started_units, 1);
      assert.strictEqual(result.summary.coverage_percent, 50);
      assert.strictEqual(result.persistence_capability.persistence_supported, true);
      assert.strictEqual(result.persistence_capability.section_scoped_progress_supported, true);
      assert.strictEqual(result.persistence_capability.supported_statuses.length, 6);
      assert.deepStrictEqual(result.persistence_capability.unsupported_statuses, []);
    });

    await test('Unauthorized section filter throws 403 FORBIDDEN_TEACHER_ASSIGNMENT', async () => {
      TeacherContextRepository.getTeacherUnitProgressData = (async () => ({
        assignments: [buildMockAssignment()],
        plans: [buildMockPlan()],
        progressRows: [],
      })) as any;

      let caught: any = null;
      try {
        await TeacherContextService.getTeacherUnitProgress(ORG_A_ID, STAFF_ID, {
          sectionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught instanceof AcademicError);
      assert.strictEqual(caught.statusCode, 403);
      assert.strictEqual(caught.code, 'FORBIDDEN_TEACHER_ASSIGNMENT');
    });

    await test('updateTeacherUnitProgress persists when teacher is authorized', async () => {
      TeacherContextRepository.findAuthorizedUnitAssignment = (async () => ({
        assignment: buildMockAssignment(),
        unit: { curriculum_unit_id: UNIT_1_ID, curriculum_plan_id: PLAN_ID },
      })) as any;

      let capturedStatus: string | null = null;
      TeacherContextRepository.upsertTeacherUnitProgress = (async (params: any) => {
        capturedStatus = params.status;
        return {
          progress: {
            unit_progress_id: 'bbbbbbbb-1111-4111-8111-111111111111',
            curriculum_unit_id: params.curriculumUnitId,
            section_id: params.sectionId,
            status: params.status,
            teacher_remarks: params.remarks,
          },
          history: {
            history_id: 'cccccccc-1111-4111-8111-111111111111',
            new_status: params.status,
          },
        };
      }) as any;

      const saved = await TeacherContextService.updateTeacherUnitProgress(
        ORG_A_ID,
        USER_ID,
        STAFF_ID,
        {
          curriculum_unit_id: UNIT_1_ID,
          section_id: SECTION_A_ID,
          academic_year_grade_subject_id: AYGS_MATH_ID,
          status: 'ONGOING',
          remarks: 'Started Chapter 1',
        },
      );

      assert.strictEqual(capturedStatus, 'ONGOING');
      assert.strictEqual(saved.progress.status, 'ONGOING');
    });

    await test('updateTeacherUnitProgress rejects invalid status with 400 VALIDATION_ERROR', async () => {
      let caught: any = null;
      try {
        await TeacherContextService.updateTeacherUnitProgress(ORG_A_ID, USER_ID, STAFF_ID, {
          curriculum_unit_id: UNIT_1_ID,
          section_id: SECTION_A_ID,
          academic_year_grade_subject_id: AYGS_MATH_ID,
          status: 'INVALID_STATUS',
        });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught instanceof AcademicError);
      assert.strictEqual(caught.statusCode, 400);
      assert.strictEqual(caught.code, 'VALIDATION_ERROR');
    });

    await test('updateTeacherUnitProgress rejects unauthorized assignment with 403', async () => {
      TeacherContextRepository.findAuthorizedUnitAssignment = (async () => null) as any;

      let caught: any = null;
      try {
        await TeacherContextService.updateTeacherUnitProgress(ORG_A_ID, USER_ID, STAFF_ID, {
          curriculum_unit_id: UNIT_1_ID,
          section_id: SECTION_A_ID,
          academic_year_grade_subject_id: AYGS_MATH_ID,
          status: 'COMPLETED',
        });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught instanceof AcademicError);
      assert.strictEqual(caught.statusCode, 403);
      assert.strictEqual(caught.code, 'FORBIDDEN_TEACHER_ASSIGNMENT');
    });

    await test('getTeacherUnitProgressHistory returns audit history for authorized teacher', async () => {
      TeacherContextRepository.findAuthorizedUnitAssignment = (async () => ({
        assignment: buildMockAssignment(),
        unit: { curriculum_unit_id: UNIT_1_ID, curriculum_plan_id: PLAN_ID },
      })) as any;
      TeacherContextRepository.getTeacherUnitProgressHistory = (async () => [
        { history_id: 'h1', previous_status: 'NOT_STARTED', new_status: 'ONGOING' },
      ]) as any;

      const history = await TeacherContextService.getTeacherUnitProgressHistory(
        ORG_A_ID,
        STAFF_ID,
        UNIT_1_ID,
        SECTION_A_ID,
        AYGS_MATH_ID,
      );

      assert.strictEqual(history.length, 1);
      assert.strictEqual(history[0].new_status, 'ONGOING');
    });
  } finally {
    TeacherContextRepository.getTeacherUnitProgressData = originalGetData;
    TeacherContextRepository.findAuthorizedUnitAssignment = originalFindAuth;
    TeacherContextRepository.upsertTeacherUnitProgress = originalUpsert;
    TeacherContextRepository.getTeacherUnitProgressHistory = originalGetHistory;
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTeacherUnitProgressTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
