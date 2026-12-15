import assert from 'assert';
import prisma from '../../../lib/prismaClient';
import {
  computeNextSequentialRollNumber,
  RollNumberService,
} from '../services/roll-number.service';
import { ClassroomRepository } from '../../classroom/classroom.repository';
import { ClassroomService } from '../../classroom/classroom.service';
import { ClassroomValidationError } from '../../classroom/classroom.types';

async function runTests() {
  console.log('--- Running Roll Number Allocation & Hybrid Classroom Attendance Spec ---');

  // 1. Sequential formatting & collision avoidance
  assert.strictEqual(computeNextSequentialRollNumber([]), 'R-01');
  assert.strictEqual(computeNextSequentialRollNumber(['R-01', 'R-02']), 'R-03');
  assert.strictEqual(computeNextSequentialRollNumber(['1', '2', '09']), 'R-10');
  assert.strictEqual(computeNextSequentialRollNumber([null, '', 'R-05']), 'R-06');
  assert.strictEqual(computeNextSequentialRollNumber(['R-99']), 'R-100');
  console.log('✓ Test 1 passed: Sequential Roll Number computation & formatting (R-XX)');

  // 2. Atomic FOR UPDATE lock + allocation inside transaction
  let lockedSectionId: string | null = null;
  const mockTx: any = {
    $queryRawUnsafe: async (_sql: string, secId: string) => {
      lockedSectionId = secId;
      return [{ section_id: secId }];
    },
    student_enrollments: {
      findMany: async () => [{ roll_number: 'R-01' }, { roll_number: 'R-02' }],
      findUnique: async ({ where }: any) =>
        where.enrollment_id === 'enr-existing'
          ? {
              enrollment_id: 'enr-existing',
              section_id: '11111111-1111-4111-8111-111111111111',
              roll_number: 'R-02',
            }
          : {
              enrollment_id: 'enr-missing',
              section_id: '11111111-1111-4111-8111-111111111111',
              roll_number: null,
            },
    },
  };

  const nextRoll = await RollNumberService.allocateNextRollNumberInTx(
    mockTx,
    '11111111-1111-4111-8111-111111111111',
  );
  assert.strictEqual(lockedSectionId, '11111111-1111-4111-8111-111111111111');
  assert.strictEqual(nextRoll, 'R-03');

  // Existing roll_number preserved on repeat confirmation (idempotency)
  const preserved = await RollNumberService.resolveMissingRollNumberForConfirmationInTx(
    mockTx,
    'enr-existing',
  );
  assert.strictEqual(preserved, 'R-02');
  const assigned = await RollNumberService.resolveMissingRollNumberForConfirmationInTx(
    mockTx,
    'enr-missing',
  );
  assert.strictEqual(assigned, 'R-03');
  console.log(
    '✓ Test 2 passed: Atomic section FOR UPDATE lock & idempotent confirmation preservation',
  );

  // 3. Safe timeline-ordered repair for existing enrolled students missing Roll Numbers
  const origQueryRawUnsafe = prisma.$queryRawUnsafe;
  const origEnrollFindMany = prisma.student_enrollments.findMany;
  const origTx = prisma.$transaction;
  const repairedUpdates: Array<{ enrollment_id: string; roll_number: string }> = [];

  try {
    let qCall = 0;
    (prisma as any).$queryRawUnsafe = async () => {
      qCall += 1;
      if (qCall === 1) {
        return [
          {
            enrollment_id: 'enr-a',
            student_id: 'stu-a',
            section_id: '22222222-2222-4222-8222-222222222222',
            enrollment_date: '2026-06-01',
            created_at: '2026-06-01T10:00:00Z',
            admission_no: 'ORG001_2026_000010',
            student_name: 'First Admitted',
            academic_year_id: 'ay-1',
            academic_year_name: '2026-2027',
            grade_name: 'Grade 1',
            section_name: 'A',
          },
          {
            enrollment_id: 'enr-b',
            student_id: 'stu-b',
            section_id: '22222222-2222-4222-8222-222222222222',
            enrollment_date: '2026-06-05',
            created_at: '2026-06-05T10:00:00Z',
            admission_no: 'ORG001_2026_000011',
            student_name: 'Second Admitted',
            academic_year_id: 'ay-1',
            academic_year_name: '2026-2027',
            grade_name: 'Grade 1',
            section_name: 'A',
          },
        ];
      }
      return [{ skipped_provisional_count: 1, skipped_unsectioned_count: 0 }];
    };

    (prisma as any).$transaction = async (fn: any) => {
      const tx = {
        $queryRawUnsafe: async () => [{ section_id: '22222222-2222-4222-8222-222222222222' }],
        student_enrollments: {
          findMany: async () => [{ roll_number: '01' }],
          update: async ({ where, data }: any) => {
            repairedUpdates.push({
              enrollment_id: where.enrollment_id,
              roll_number: data.roll_number,
            });
            return {};
          },
        },
      };
      return fn(tx);
    };

    const repairReport = await RollNumberService.repairMissingRollNumbers(
      '33333333-3333-4333-8333-333333333333',
      { dryRun: false },
    );
    assert.strictEqual(repairReport.repaired_count, 2);
    assert.strictEqual(repairReport.skipped_provisional_count, 1);
    assert.deepStrictEqual(repairedUpdates, [
      { enrollment_id: 'enr-a', roll_number: 'R-02' },
      { enrollment_id: 'enr-b', roll_number: 'R-03' },
    ]);
    console.log(
      '✓ Test 3 passed: Timeline-ordered repair skips provisional & preserves existing rolls',
    );
  } finally {
    (prisma as any).$queryRawUnsafe = origQueryRawUnsafe;
    (prisma.student_enrollments as any).findMany = origEnrollFindMany;
    (prisma as any).$transaction = origTx;
  }

  // 4. Hybrid Classroom bulk attendance succeeds when students have roll_number: null
  const origResolveTeacher = ClassroomService.resolveTeacherOrThrow;
  const origFindSessionOwned = ClassroomRepository.findRawSessionOwnedByTeacher;
  const origGetRoster = ClassroomRepository.getSessionRosterWithAttendance;
  const origUpsertBatch = ClassroomRepository.upsertAttendanceBatch;
  const origGetDetail = ClassroomService.getTeacherSessionDetail;

  try {
    ClassroomService.resolveTeacherOrThrow = async () =>
      ({ staff_id: 'staff-1', full_name: 'Tarun Patel' }) as any;
    ClassroomRepository.findRawSessionOwnedByTeacher = async () =>
      ({
        session_id: 'sess-1',
        section_id: 'sec-1',
        academic_year_grade_id: 'ayg-1',
        session_date: '2026-12-15',
        session_status: 'in_progress',
        delivery_mode: 'hybrid',
      }) as any;
    ClassroomRepository.getSessionRosterWithAttendance = async () => [
      {
        student_id: 'stu-with-roll',
        enrollment_id: 'enr-1',
        admission_no: 'ORG001_2026_000001',
        roll_number: '01',
        full_name: 'Student With Roll',
      } as any,
      {
        student_id: 'stu-no-roll',
        enrollment_id: 'enr-2',
        admission_no: 'ORG001_2026_000002',
        roll_number: null,
        full_name: 'Student Without Roll',
      } as any,
    ];

    let savedRecords: any[] = [];
    ClassroomRepository.upsertAttendanceBatch = async ({ records }) => {
      savedRecords = records;
      return records.length;
    };
    ClassroomService.getTeacherSessionDetail = async () => ({
      session: {
        session_id: 'sess-1',
        subject_name: 'Mathematics',
        session_date: '2026-12-15',
      } as any,
      roster: [],
      flipped_preparation: null,
      capabilities: {} as any,
    });

    const res = await ClassroomService.markTeacherAttendance('org-1', 'user-1', 'sess-1', [
      {
        student_id: 'stu-with-roll',
        enrollment_id: 'enr-1',
        attendance_status: 'present',
        participation_mode: 'physical',
      },
      {
        student_id: 'stu-no-roll',
        enrollment_id: 'enr-2',
        attendance_status: 'present',
        participation_mode: 'online',
      },
    ]);

    assert.strictEqual(res.updated_count, 2);
    assert.strictEqual(savedRecords.length, 2);
    assert.strictEqual(savedRecords[1].student_id, 'stu-no-roll');

    // Out-of-roster student is still rejected
    await assert.rejects(
      () =>
        ClassroomService.markTeacherAttendance('org-1', 'user-1', 'sess-1', [
          {
            student_id: 'stu-outsider',
            enrollment_id: 'enr-x',
            attendance_status: 'present',
            participation_mode: 'physical',
          },
        ]),
      ClassroomValidationError,
    );
    console.log(
      '✓ Test 4 passed: Hybrid Classroom bulk attendance saves with null roll_number & blocks outsiders',
    );
  } finally {
    ClassroomService.resolveTeacherOrThrow = origResolveTeacher;
    ClassroomRepository.findRawSessionOwnedByTeacher = origFindSessionOwned;
    ClassroomRepository.getSessionRosterWithAttendance = origGetRoster;
    ClassroomRepository.upsertAttendanceBatch = origUpsertBatch;
    ClassroomService.getTeacherSessionDetail = origGetDetail;
  }

  console.log('ALL ROLL NUMBER & ATTENDANCE TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Spec failed:', err);
  process.exit(1);
});
