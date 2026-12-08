import assert from 'node:assert/strict';
import http from 'node:http';
import prisma from '../../../lib/prismaClient';
import { app } from '../../../app';
import { sessionService, SessionService } from '../../../auth/session.service';
import { FacultyAssignmentService } from '../services/faculty-assignment.service';
import { SectionService } from '../services/section.service';
import { FeedValidationService } from '../../communication/services/feed-validation.service';
import { FeedVisibilityService } from '../../communication/services/feed-visibility.service';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const AY_ID = '33333333-3333-4333-8333-333333333333';
const AYG_1 = '44444444-4444-4444-8444-444444444444';
const AYG_2 = '55555555-5555-4555-8555-555555555555';
const SEC_1A = '66666666-6666-4666-8666-666666666666';
const AYGS_MATH_G1 = '77777777-7777-4777-8777-777777777777';
const AYGS_MATH_G2 = '88888888-8888-4888-8888-888888888888';
const STAFF_ACTIVE = '99999999-9999-4999-8999-999999999999';
const STAFF_ACTIVE_2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STAFF_INACTIVE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADMIN_USER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PARENT_USER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const TEACHER_USER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ASSIGN_1 = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

async function httpJson(
  server: http.Server,
  method: string,
  path: string,
  token: string,
  body?: unknown,
): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const addr = server.address() as any;
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(payload
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
            : {}),
        },
      },
      (res) => {
        let out = '';
        res.on('data', (c) => (out += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, data: out ? JSON.parse(out) : null });
          } catch {
            resolve({ status: res.statusCode || 500, data: out });
          }
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void>) {
    try {
      await fn();
      console.log(`  [PASS] ${name}`);
      passed += 1;
    } catch (err: any) {
      console.error(`  [FAIL] ${name}: ${err?.message || err}`);
      failed += 1;
    }
  }

  console.log('\n=== Academic Setup: Class Teacher & Subject Teacher Assignment Suite ===');

  // In-memory state for non-destructive Prisma stubbing
  let currentClassTeacherId: string | null = null;
  let assignmentsStore: Array<{
    faculty_assignment_id: string;
    section_id: string;
    academic_year_grade_subject_id: string;
    staff_id: string;
    assignment_role: 'primary' | 'co_teacher';
    is_active: boolean;
    effective_from: Date;
    effective_to: Date | null;
    created_at: Date;
  }> = [];

  const staffLookup = (orgId: string, staffId: string) => {
    if (orgId !== ORG_A) return null;
    if (staffId === STAFF_ACTIVE) {
      return {
        staff_id: STAFF_ACTIVE,
        org_id: ORG_A,
        user_id: TEACHER_USER,
        employee_code: 'EMP-001',
        is_active: true,
        users_staff_user_idTousers: {
          user_id: TEACHER_USER,
          first_name: 'Anita',
          last_name: 'Sharma',
          email: 'anita@school.edu',
          status: 'active',
        },
        designations: { designation_name: 'Senior Teacher', is_teaching_role: true },
      };
    }
    if (staffId === STAFF_ACTIVE_2) {
      return {
        staff_id: STAFF_ACTIVE_2,
        org_id: ORG_A,
        user_id: '12121212-1212-4121-8121-121212121212',
        employee_code: 'EMP-002',
        is_active: true,
        users_staff_user_idTousers: {
          user_id: '12121212-1212-4121-8121-121212121212',
          first_name: 'Ravi',
          last_name: 'Kumar',
          email: 'ravi@school.edu',
          status: 'active',
        },
        designations: { designation_name: 'Teacher', is_teaching_role: true },
      };
    }
    if (staffId === STAFF_INACTIVE) {
      return {
        staff_id: STAFF_INACTIVE,
        org_id: ORG_A,
        user_id: '13131313-1313-4131-8131-131313131313',
        employee_code: 'EMP-003',
        is_active: false,
        users_staff_user_idTousers: { status: 'active' },
      };
    }
    return null;
  };

  // Stub Prisma methods cleanly
  (prisma as any).organizations.findFirst = async (args: any) => ({
    org_id: args?.where?.org_id || ORG_A,
    status: 'active',
  });
  (prisma as any).organizations.findUnique = async (args: any) => ({
    org_id: args?.where?.org_id || ORG_A,
    status: 'active',
  });
  (prisma as any).academic_years.findFirst = async (args: any) => {
    if (args?.where?.org_id && args.where.org_id !== ORG_A) return null;
    return {
      academic_year_id: AY_ID,
      org_id: ORG_A,
      academic_year_name: '2026-2027',
      status: 'teaching',
      start_date: new Date('2026-04-01'),
      end_date: new Date('2027-03-31'),
    };
  };
  (prisma as any).sections.findFirst = async (args: any) => {
    const orgFilter = args?.where?.academic_year_grades?.academic_years?.org_id;
    if (orgFilter && orgFilter !== ORG_A) return null;
    if (args?.where?.section_id && args.where.section_id !== SEC_1A) return null;
    return {
      section_id: SEC_1A,
      academic_year_grade_id: AYG_1,
      section_name: 'A',
      class_teacher_id: currentClassTeacherId,
      is_active: true,
      academic_year_grades: {
        academic_year_grade_id: AYG_1,
        academic_year_id: AY_ID,
        academic_years: { org_id: ORG_A, academic_year_name: '2026-2027' },
        grades: { grade_id: 'g1', grade_name: 'Grade 1', grade_code: 'G1' },
      },
      staff: currentClassTeacherId ? staffLookup(ORG_A, currentClassTeacherId) : null,
    };
  };
  (prisma as any).sections.findMany = async (args: any) => {
    const orgFilter = args?.where?.academic_year_grades?.academic_years?.org_id;
    if (orgFilter && orgFilter !== ORG_A) return [];
    if (args?.where?.section_id?.in) {
      return args.where.section_id.in.includes(SEC_1A)
        ? [
            {
              section_id: SEC_1A,
              academic_year_grade_id: AYG_1,
              academic_year_grades: { academic_year_id: AY_ID },
            },
          ]
        : [];
    }
    if (args?.where?.class_teacher_id) {
      return currentClassTeacherId === args.where.class_teacher_id
        ? [{ section_id: SEC_1A, academic_year_grade_id: AYG_1 }]
        : [];
    }
    if (args?.where?.staff?.user_id === TEACHER_USER) {
      return currentClassTeacherId === STAFF_ACTIVE ? [{ section_id: SEC_1A }] : [];
    }
    return [];
  };
  (prisma as any).sections.update = async (args: any) => {
    if (args?.data && 'class_teacher_id' in args.data) {
      currentClassTeacherId = args.data.class_teacher_id;
    }
    return {
      section_id: SEC_1A,
      academic_year_grade_id: AYG_1,
      section_name: 'A',
      class_teacher_id: currentClassTeacherId,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date(),
      academic_year_grades: {
        academic_year_grade_id: AYG_1,
        academic_year_id: AY_ID,
        academic_years: { org_id: ORG_A, academic_year_name: '2026-2027' },
        grades: { grade_id: 'g1', grade_name: 'Grade 1', grade_code: 'G1' },
      },
      staff: currentClassTeacherId ? staffLookup(ORG_A, currentClassTeacherId) : null,
    };
  };
  (prisma as any).staff.findFirst = async (args: any) => {
    if (args?.where?.user_id === TEACHER_USER && args?.where?.org_id === ORG_A) {
      return { staff_id: STAFF_ACTIVE };
    }
    return staffLookup(args?.where?.org_id || ORG_A, args?.where?.staff_id);
  };
  (prisma as any).staff.findMany = async (args: any) => {
    if (args?.where?.org_id !== ORG_A) return [];
    const ids: string[] = args?.where?.staff_id?.in || [];
    return ids.map((id) => staffLookup(ORG_A, id)).filter(Boolean);
  };
  (prisma as any).academic_year_grade_subjects.findFirst = async (args: any) => {
    const orgFilter = args?.where?.academic_year_grades?.academic_years?.org_id;
    if (orgFilter && orgFilter !== ORG_A) return null;
    const id = args?.where?.academic_year_grade_subject_id;
    if (id === AYGS_MATH_G1) {
      return {
        academic_year_grade_subject_id: AYGS_MATH_G1,
        academic_year_grade_id: AYG_1,
        subject_id: 'sub-math',
        is_active: true,
        subjects: { subject_id: 'sub-math', subject_name: 'Mathematics', is_active: true },
      };
    }
    if (id === AYGS_MATH_G2) {
      return {
        academic_year_grade_subject_id: AYGS_MATH_G2,
        academic_year_grade_id: AYG_2,
        subject_id: 'sub-math',
        is_active: true,
        subjects: { subject_id: 'sub-math', subject_name: 'Mathematics', is_active: true },
      };
    }
    return null;
  };
  (prisma as any).staff_subject_qualifications.findFirst = async () => null;
  (prisma as any).timetable_entries.findFirst = async () => null;
  (prisma as any).academic_year_grade_subjects.findMany = async (args: any) => {
    const ids: string[] = args?.where?.academic_year_grade_subject_id?.in || [];
    const out: any[] = [];
    if (ids.includes(AYGS_MATH_G1)) {
      out.push({
        academic_year_grade_subject_id: AYGS_MATH_G1,
        academic_year_grade_id: AYG_1,
        subject_id: 'sub-math',
        is_active: true,
      });
    }
    if (ids.includes(AYGS_MATH_G2)) {
      out.push({
        academic_year_grade_subject_id: AYGS_MATH_G2,
        academic_year_grade_id: AYG_2,
        subject_id: 'sub-math',
        is_active: true,
      });
    }
    return out;
  };
  (prisma as any).section_subject_faculty_assignments.findFirst = async (args: any) => {
    const orgFilter = args?.where?.sections?.academic_year_grades?.academic_years?.org_id;
    if (orgFilter && orgFilter !== ORG_A) return null;
    if (args?.where?.faculty_assignment_id) {
      const found = assignmentsStore.find(
        (a) => a.faculty_assignment_id === args.where.faculty_assignment_id,
      );
      if (!found) return null;
      return {
        ...found,
        sections: {
          academic_year_grades: {
            academic_years: {
              start_date: new Date('2026-04-01'),
              end_date: new Date('2027-03-31'),
            },
          },
        },
      };
    }
    return (
      assignmentsStore.find(
        (a) =>
          a.section_id === args?.where?.section_id &&
          a.academic_year_grade_subject_id === args?.where?.academic_year_grade_subject_id &&
          a.staff_id === args?.where?.staff_id &&
          a.assignment_role === args?.where?.assignment_role &&
          a.is_active === true,
      ) || null
    );
  };
  (prisma as any).section_subject_faculty_assignments.findMany = async (args: any) => {
    if (args?.where?.staff?.user_id === TEACHER_USER) {
      return assignmentsStore
        .filter((a) => a.is_active && a.staff_id === STAFF_ACTIVE)
        .map((a) => ({ section_id: a.section_id }));
    }
    if (args?.where?.staff_id === STAFF_ACTIVE) {
      return assignmentsStore
        .filter((a) => a.is_active && a.staff_id === STAFF_ACTIVE)
        .map((a) => ({ section_id: a.section_id, sections: { academic_year_grade_id: AYG_1 } }));
    }
    return assignmentsStore.filter(
      (a) =>
        (!args?.where?.section_id || a.section_id === args.where.section_id) &&
        (!args?.where?.academic_year_grade_subject_id ||
          a.academic_year_grade_subject_id === args.where.academic_year_grade_subject_id) &&
        (!args?.where?.assignment_role || a.assignment_role === args.where.assignment_role) &&
        (args?.where?.is_active === undefined || a.is_active === args.where.is_active),
    );
  };
  (prisma as any).section_subject_faculty_assignments.create = async (args: any) => {
    const created = {
      faculty_assignment_id:
        assignmentsStore.length === 0 ? ASSIGN_1 : `fa-${assignmentsStore.length + 1}`,
      ...args.data,
      created_at: new Date(),
      staff: staffLookup(ORG_A, args.data.staff_id),
    };
    assignmentsStore.push(created);
    return created;
  };
  (prisma as any).section_subject_faculty_assignments.update = async (args: any) => {
    const row = assignmentsStore.find(
      (a) => a.faculty_assignment_id === args.where.faculty_assignment_id,
    );
    if (row) Object.assign(row, args.data);
    return row;
  };
  (prisma as any).section_subject_faculty_assignments.updateMany = async (args: any) => {
    let count = 0;
    for (const row of assignmentsStore) {
      const idMatch =
        !args.where.faculty_assignment_id?.in ||
        args.where.faculty_assignment_id.in.includes(row.faculty_assignment_id);
      const secMatch = !args.where.section_id || row.section_id === args.where.section_id;
      const aygsMatch =
        !args.where.academic_year_grade_subject_id ||
        row.academic_year_grade_subject_id === args.where.academic_year_grade_subject_id;
      const roleMatch =
        !args.where.assignment_role || row.assignment_role === args.where.assignment_role;
      const activeMatch =
        args.where.is_active === undefined || row.is_active === args.where.is_active;
      if (idMatch && secMatch && aygsMatch && roleMatch && activeMatch) {
        Object.assign(row, args.data);
        count += 1;
      }
    }
    return { count };
  };
  (prisma as any).$transaction = async (fn: any) => fn(prisma);

  // 1. Class Teacher Assignment Tests
  await test('CT-01: Assign, update, and remove Class Teacher on section', async () => {
    const assigned = await SectionService.assignClassTeacher(
      ORG_A,
      SEC_1A,
      STAFF_ACTIVE,
      ADMIN_USER,
    );
    assert.equal(assigned.class_teacher_id, STAFF_ACTIVE);

    const changed = await SectionService.assignClassTeacher(
      ORG_A,
      SEC_1A,
      STAFF_ACTIVE_2,
      ADMIN_USER,
    );
    assert.equal(changed.class_teacher_id, STAFF_ACTIVE_2);

    const removed = await SectionService.assignClassTeacher(ORG_A, SEC_1A, null, ADMIN_USER);
    assert.equal(removed.class_teacher_id, null);
  });

  await test('CT-02: Reject inactive teacher and cross-tenant staff for Class Teacher', async () => {
    await assert.rejects(
      () => SectionService.assignClassTeacher(ORG_A, SEC_1A, STAFF_INACTIVE, ADMIN_USER),
      /inactive/i,
    );
    await assert.rejects(
      () => SectionService.assignClassTeacher(ORG_B, SEC_1A, STAFF_ACTIVE, ADMIN_USER),
      /not found/i,
    );
  });

  // 2. Subject Teacher Assignment Tests
  await test('ST-01: Assign primary subject teacher, replace preserves old row as inactive, add co-teacher, remove', async () => {
    assignmentsStore = [];
    const first = await FacultyAssignmentService.assignSubjectTeacher(
      ORG_A,
      {
        section_id: SEC_1A,
        academic_year_grade_subject_id: AYGS_MATH_G1,
        staff_id: STAFF_ACTIVE,
        assignment_role: 'primary',
        is_qualification_override: false,
        replace_existing: true,
      },
      ADMIN_USER,
    );
    assert.equal(first.staff_id, STAFF_ACTIVE);
    assert.equal(first.is_active, true);
    assert.equal((first as any).is_qualification_override, true);
    assert.equal((first as any).override_approved_by, ADMIN_USER);

    // Replace primary with STAFF_ACTIVE_2
    const second = await FacultyAssignmentService.assignSubjectTeacher(
      ORG_A,
      {
        section_id: SEC_1A,
        academic_year_grade_subject_id: AYGS_MATH_G1,
        staff_id: STAFF_ACTIVE_2,
        assignment_role: 'primary',
        is_qualification_override: false,
        replace_existing: true,
      },
      ADMIN_USER,
    );
    assert.equal(second.staff_id, STAFF_ACTIVE_2);
    assert.equal(
      assignmentsStore[0].is_active,
      false,
      'Old assignment deactivated to preserve history/FKs',
    );
    assert.ok(assignmentsStore[0].effective_to !== null);

    // Co-teacher added alongside active primary
    const co = await FacultyAssignmentService.assignSubjectTeacher(
      ORG_A,
      {
        section_id: SEC_1A,
        academic_year_grade_subject_id: AYGS_MATH_G1,
        staff_id: STAFF_ACTIVE,
        assignment_role: 'co_teacher',
        is_qualification_override: false,
        replace_existing: true,
      },
      ADMIN_USER,
    );
    assert.equal(co.assignment_role, 'co_teacher');
    assert.equal(assignmentsStore.filter((a) => a.is_active).length, 2);

    // Soft-remove co-teacher
    const removed = await FacultyAssignmentService.removeSubjectTeacher(
      ORG_A,
      co.faculty_assignment_id,
      ADMIN_USER,
    );
    assert.equal(removed.is_active, false);
  });

  await test('ST-02: Reject subject-grade incompatibility & inactive staff', async () => {
    await assert.rejects(
      () =>
        FacultyAssignmentService.assignSubjectTeacher(
          ORG_A,
          {
            section_id: SEC_1A,
            academic_year_grade_subject_id: AYGS_MATH_G2,
            staff_id: STAFF_ACTIVE,
            assignment_role: 'primary',
            is_qualification_override: false,
            replace_existing: true,
          },
          ADMIN_USER,
        ),
      /does not belong to the selected section grade/i,
    );

    await assert.rejects(
      () =>
        FacultyAssignmentService.assignSubjectTeacher(
          ORG_A,
          {
            section_id: SEC_1A,
            academic_year_grade_subject_id: AYGS_MATH_G1,
            staff_id: STAFF_INACTIVE,
            assignment_role: 'primary',
            is_qualification_override: false,
            replace_existing: true,
          },
          ADMIN_USER,
        ),
      /inactive/i,
    );
  });

  // 3. Bulk Atomic Validation & Cleanup Tests
  await test('BULK-01: Atomic bulk validation rejects entire batch on invalid row without partial writes', async () => {
    const beforeTeacher = currentClassTeacherId;
    await assert.rejects(
      () =>
        FacultyAssignmentService.bulkSaveAssignments(
          ORG_A,
          {
            academic_year_id: AY_ID,
            confirm_overwrite: true,
            class_teacher_assignments: [{ section_id: SEC_1A, staff_id: STAFF_ACTIVE }],
            subject_teacher_assignments: [
              {
                section_id: SEC_1A,
                academic_year_grade_subject_id: AYGS_MATH_G2, // Mismatched grade!
                staff_id: STAFF_ACTIVE,
                assignment_role: 'primary',
                is_qualification_override: false,
              },
            ],
          },
          ADMIN_USER,
        ),
      /Bulk validation failed/i,
    );
    assert.equal(
      currentClassTeacherId,
      beforeTeacher,
      'Class teacher must remain unchanged on batch failure',
    );
  });

  await test('BULK-02: Valid bulk save updates both class teacher and subject teacher atomically', async () => {
    const res = await FacultyAssignmentService.bulkSaveAssignments(
      ORG_A,
      {
        academic_year_id: AY_ID,
        confirm_overwrite: true,
        class_teacher_assignments: [{ section_id: SEC_1A, staff_id: STAFF_ACTIVE }],
        subject_teacher_assignments: [
          {
            section_id: SEC_1A,
            academic_year_grade_subject_id: AYGS_MATH_G1,
            staff_id: STAFF_ACTIVE,
            assignment_role: 'primary',
            is_qualification_override: false,
          },
        ],
      },
      ADMIN_USER,
    );
    assert.equal(res.classTeachersUpdated, 1);
    assert.equal(res.subjectTeachersUpdated, 1);
    assert.equal(currentClassTeacherId, STAFF_ACTIVE);
  });

  // 4. Integration & HTTP Security Tests
  await test('INT-01: Communication feed scope includes subject-teacher sections', async () => {
    currentClassTeacherId = null; // Remove class teacher role; keep only subject teacher assignment
    const scope = await FeedVisibilityService.getTeacherAcademicScope(prisma, ORG_A, TEACHER_USER);
    assert.ok(scope.sectionIds.includes(SEC_1A));
    assert.ok(scope.gradeIds.includes(AYG_1));

    await FeedValidationService.validateTeacherAcademicScope(
      prisma,
      ORG_A,
      TEACHER_USER,
      [AYG_1],
      [SEC_1A],
    );
  });

  // HTTP Authorization Tests
  sessionService.validateSession = async (token: string) => {
    if (token === 'admin-token') {
      return {
        id: ADMIN_USER,
        email: 'admin@school.edu',
        org_id: ORG_A,
        school_id: ORG_A,
        full_name: 'Admin',
        roles: ['ADMIN'],
        permissions: SessionService.derivePermissions(['ADMIN'], false),
        login_status: 'APPROVED',
      };
    }
    return {
      id: PARENT_USER,
      email: 'parent@school.edu',
      org_id: ORG_A,
      school_id: ORG_A,
      full_name: 'Parent',
      roles: ['PARENT'],
      permissions: SessionService.derivePermissions(['PARENT'], false),
      login_status: 'APPROVED',
    };
  };

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    await test('SEC-01: PARENT rejected (403) on class teacher, subject teacher, and bulk endpoints', async () => {
      const ct = await httpJson(
        server,
        'PATCH',
        `/api/v1/academic/sections/${SEC_1A}/class-teacher`,
        'parent-token',
        {
          staff_id: STAFF_ACTIVE,
        },
      );
      assert.equal(ct.status, 403);

      const st = await httpJson(
        server,
        'POST',
        '/api/v1/academic/faculty-assignments',
        'parent-token',
        {
          section_id: SEC_1A,
          academic_year_grade_subject_id: AYGS_MATH_G1,
          staff_id: STAFF_ACTIVE,
        },
      );
      assert.equal(st.status, 403);

      const bulk = await httpJson(
        server,
        'POST',
        '/api/v1/academic/faculty-assignments/bulk',
        'parent-token',
        {
          academic_year_id: AY_ID,
          class_teacher_assignments: [],
          subject_teacher_assignments: [],
        },
      );
      assert.equal(bulk.status, 403);
    });

    await test('INT-02: Faculty overview counts subject-teacher sections via HTTP GET', async () => {
      sessionService.validateSession = async () => ({
        id: TEACHER_USER,
        email: 'anita@school.edu',
        org_id: ORG_A,
        school_id: ORG_A,
        full_name: 'Anita Sharma',
        roles: ['TEACHER'],
        permissions: SessionService.derivePermissions(['TEACHER'], false),
        login_status: 'APPROVED',
      });
      const res = await httpJson(server, 'GET', '/api/dashboard/faculty/overview', 'teacher-token');
      assert.equal(res.status, 200);
      assert.equal(res.data.sections_count, 1);
    });
  } finally {
    server.close();
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
