import assert from 'node:assert/strict';
import http from 'node:http';
import prisma from '../../../lib/prismaClient';
import { app } from '../../../app';
import { sessionService, SessionService } from '../../../auth/session.service';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const AY_2026 = '22222222-2222-4222-8222-222222222222';
const AYG_1 = '33333333-3333-4333-8333-333333333333';
const AYG_2 = '44444444-4444-4444-8444-444444444444';
const AYG_5 = '55555555-5555-4555-8555-555555555555';
const AYG_9 = '66666666-6666-4666-8666-666666666666';
const SUB_MATH = '77777777-7777-4777-8777-777777777701';
const SUB_ENG = '77777777-7777-4777-8777-777777777702';
const SUB_SCI = '77777777-7777-4777-8777-777777777703';
const SUB_EVS = '77777777-7777-4777-8777-777777777704';
const SUB_CS = '77777777-7777-4777-8777-777777777705';
const SEC_1A = '88888888-8888-4888-8888-888888888801';
const SEC_1B = '88888888-8888-4888-8888-888888888802';
const SEC_5C = '88888888-8888-4888-8888-888888888803';
const SEC_9B = '88888888-8888-4888-8888-888888888804';
const SEC_9C = '88888888-8888-4888-8888-888888888805';
const STAFF_ANUJ = '99999999-9999-4999-8999-999999999999';
const ADMIN_USER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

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
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, data: raw ? JSON.parse(raw) : null });
          } catch {
            resolve({ status: res.statusCode || 500, data: raw });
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
  const db: any = prisma;
  const aygsStore = new Map<string, any>();
  const assignStore = new Map<string, any>();
  let aygsSeq = 1;
  let assignSeq = 1;

  const yearGrades = [
    {
      academic_year_grade_id: AYG_1,
      academic_year_id: AY_2026,
      grade_id: 'g1',
      grades: { grade_id: 'g1', grade_name: 'Class 1' },
    },
    {
      academic_year_grade_id: AYG_2,
      academic_year_id: AY_2026,
      grade_id: 'g2',
      grades: { grade_id: 'g2', grade_name: 'Class 2' },
    },
    {
      academic_year_grade_id: AYG_5,
      academic_year_id: AY_2026,
      grade_id: 'g5',
      grades: { grade_id: 'g5', grade_name: 'Class 5' },
    },
    {
      academic_year_grade_id: AYG_9,
      academic_year_id: AY_2026,
      grade_id: 'g9',
      grades: { grade_id: 'g9', grade_name: 'Class 9' },
    },
  ];
  const subjectsList = [SUB_MATH, SUB_ENG, SUB_SCI, SUB_EVS, SUB_CS].map((id, i) => ({
    subject_id: id,
    org_id: ORG_A,
    is_active: true,
    subject_name: ['Mathematics', 'English', 'Science', 'EVS', 'Computer Science'][i],
    subject_code: ['MATH', 'ENG', 'SCI', 'EVS', 'CS'][i],
  }));
  const sectionsMap = new Map<string, any>([
    [
      SEC_1A,
      { section_id: SEC_1A, academic_year_grade_id: AYG_1, section_name: 'A', is_active: true },
    ],
    [
      SEC_1B,
      { section_id: SEC_1B, academic_year_grade_id: AYG_1, section_name: 'B', is_active: true },
    ],
    [
      SEC_5C,
      { section_id: SEC_5C, academic_year_grade_id: AYG_5, section_name: 'C', is_active: true },
    ],
    [
      SEC_9B,
      { section_id: SEC_9B, academic_year_grade_id: AYG_9, section_name: 'B', is_active: true },
    ],
    [
      SEC_9C,
      { section_id: SEC_9C, academic_year_grade_id: AYG_9, section_name: 'C', is_active: true },
    ],
  ]);

  (sessionService as any).validateSession = async () => ({
    id: ADMIN_USER,
    email: 'admin@school.edu',
    org_id: ORG_A,
    school_id: ORG_A,
    full_name: 'Admin',
    roles: ['ADMIN'],
    permissions: SessionService.derivePermissions(['ADMIN'], false),
    login_status: 'APPROVED',
  });

  db.organizations = {
    findFirst: async () => ({ org_id: ORG_A, status: 'active' }),
  };
  db.academic_years = {
    findFirst: async () => ({
      academic_year_id: AY_2026,
      academic_year_name: '2026-2027',
      status: 'teaching',
      start_date: new Date('2026-04-01'),
      end_date: new Date('2027-03-31'),
    }),
  };
  db.academic_year_grades = {
    findFirst: async ({ where }: any) => {
      const yg = yearGrades.find((y) => y.academic_year_grade_id === where?.academic_year_grade_id);
      if (!yg) return null;
      return {
        ...yg,
        academic_year_grade_subjects: Array.from(aygsStore.values()).filter(
          (a) => a.academic_year_grade_id === yg.academic_year_grade_id && a.is_active,
        ),
      };
    },
    findMany: async ({ where }: any) => {
      const ids: string[] | undefined = where?.academic_year_grade_id?.in;
      return yearGrades.filter((y) => !ids || ids.includes(y.academic_year_grade_id));
    },
  };
  db.subjects = {
    findMany: async ({ where }: any) => {
      const ids: string[] | undefined = where?.subject_id?.in;
      return subjectsList.filter((s) => !ids || ids.includes(s.subject_id));
    },
  };
  db.academic_year_grade_subjects = {
    findMany: async ({ where }: any) =>
      Array.from(aygsStore.values()).filter(
        (a) =>
          !where?.academic_year_grade_id ||
          a.academic_year_grade_id === where.academic_year_grade_id,
      ),
    findFirst: async ({ where }: any) => {
      const a = aygsStore.get(where?.academic_year_grade_subject_id);
      if (!a) return null;
      const yg = yearGrades.find((y) => y.academic_year_grade_id === a.academic_year_grade_id);
      return {
        ...a,
        academic_year_grades: {
          ...yg,
          academic_years: { start_date: new Date('2026-04-01'), end_date: new Date('2027-03-31') },
        },
        subjects: subjectsList.find((s) => s.subject_id === a.subject_id),
      };
    },
    create: async ({ data }: any) => {
      const id = `00000000-0000-4000-8000-${String(aygsSeq++).padStart(12, '0')}`;
      const rec = { academic_year_grade_subject_id: id, ...data };
      aygsStore.set(id, rec);
      return rec;
    },
    update: async ({ where, data }: any) => {
      const existing = aygsStore.get(where.academic_year_grade_subject_id);
      const updated = { ...existing, ...data };
      aygsStore.set(where.academic_year_grade_subject_id, updated);
      return updated;
    },
  };
  db.sections = {
    findFirst: async ({ where }: any) => {
      const sec = sectionsMap.get(where?.section_id);
      if (!sec) return null;
      const yg = yearGrades.find((y) => y.academic_year_grade_id === sec.academic_year_grade_id);
      return {
        ...sec,
        academic_year_grades: {
          ...yg,
          academic_years: {
            org_id: ORG_A,
            start_date: new Date('2026-04-01'),
            end_date: new Date('2027-03-31'),
          },
        },
      };
    },
  };
  db.staff = {
    findFirst: async ({ where }: any) => {
      if (where?.staff_id !== STAFF_ANUJ) return null;
      return {
        staff_id: STAFF_ANUJ,
        org_id: ORG_A,
        employee_code: 'EMP-101',
        is_active: true,
        users_staff_user_idTousers: { first_name: 'Anuj', last_name: 'Saxena', status: 'active' },
        designations: { designation_name: 'Senior Teacher', is_teaching_role: true },
      };
    },
  };
  db.staff_subject_qualifications = { findFirst: async () => null };
  db.timetable_entries = { count: async () => 0, findFirst: async () => null };
  db.assessments = { count: async () => 0 };
  db.section_subject_faculty_assignments = {
    findMany: async ({ where }: any) =>
      Array.from(assignStore.values()).filter((a) => {
        if (where?.section_id && a.section_id !== where.section_id) return false;
        if (
          where?.academic_year_grade_subject_id &&
          a.academic_year_grade_subject_id !== where.academic_year_grade_subject_id
        ) {
          return false;
        }
        if (where?.is_active !== undefined && a.is_active !== where.is_active) return false;
        return true;
      }),
    findFirst: async ({ where }: any) => {
      const rec = assignStore.get(where?.faculty_assignment_id);
      if (!rec) return null;
      const sec = sectionsMap.get(rec.section_id);
      return {
        ...rec,
        sections: {
          ...sec,
          academic_year_grades: {
            academic_years: {
              start_date: new Date('2026-04-01'),
              end_date: new Date('2027-03-31'),
            },
          },
        },
      };
    },
    count: async ({ where }: any) =>
      Array.from(assignStore.values()).filter((a) => {
        if (
          where?.academic_year_grade_subject_id &&
          a.academic_year_grade_subject_id !== where.academic_year_grade_subject_id
        ) {
          return false;
        }
        if (where?.is_active !== undefined && a.is_active !== where.is_active) return false;
        return true;
      }).length,
    create: async ({ data }: any) => {
      const id = `10000000-0000-4000-8000-${String(assignSeq++).padStart(12, '0')}`;
      const rec = {
        faculty_assignment_id: id,
        ...data,
        staff: {
          staff_id: STAFF_ANUJ,
          employee_code: 'EMP-101',
          is_active: true,
          users_staff_user_idTousers: { first_name: 'Anuj', last_name: 'Saxena', status: 'active' },
          designations: { designation_name: 'Senior Teacher', is_teaching_role: true },
        },
      };
      assignStore.set(id, rec);
      return rec;
    },
    update: async ({ where, data }: any) => {
      const existing = assignStore.get(where.faculty_assignment_id);
      const updated = { ...existing, ...data };
      assignStore.set(where.faculty_assignment_id, updated);
      return updated;
    },
  };
  db.$transaction = async (fn: any) => fn(db);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  let passed = 0;
  let failed = 0;
  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed += 1;
    } catch (err: any) {
      console.error(`[FAIL] ${name}:`, err?.stack || err);
      failed += 1;
    }
  }

  try {
    await test('SUB-01: Bulk apply 5 subjects to Class 1 and copy safely to Class 2 & Class 5', async () => {
      const applyRes = await httpJson(
        server,
        'POST',
        '/api/v1/academic/year-grades/subjects/bulk',
        'admin-token',
        {
          target_academic_year_grade_ids: [AYG_1],
          subject_ids: [SUB_MATH, SUB_ENG, SUB_SCI, SUB_EVS, SUB_CS],
          mode: 'add_missing',
        },
      );
      assert.equal(applyRes.status, 201);
      assert.equal(applyRes.data.data.added_count, 5);

      const copyRes = await httpJson(
        server,
        'POST',
        `/api/v1/academic/year-grades/${AYG_1}/subjects/copy`,
        'admin-token',
        {
          target_academic_year_grade_ids: [AYG_2, AYG_5, AYG_9],
          mode: 'add_missing',
        },
      );
      assert.equal(copyRes.status, 201);
      assert.equal(copyRes.data.data.added_count, 15);

      // Re-copying with add_missing skips all existing without duplicating
      const reCopyRes = await httpJson(
        server,
        'POST',
        `/api/v1/academic/year-grades/${AYG_1}/subjects/copy`,
        'admin-token',
        {
          target_academic_year_grade_ids: [AYG_2],
          mode: 'add_missing',
        },
      );
      assert.equal(reCopyRes.status, 201);
      assert.equal(reCopyRes.data.data.added_count, 0);
      assert.equal(reCopyRes.data.data.skipped_existing_count, 5);
    });

    await test('SUB-02: Replace mode requires confirmation and removes unlinked subjects safely', async () => {
      const noConfirm = await httpJson(
        server,
        'POST',
        '/api/v1/academic/year-grades/subjects/bulk',
        'admin-token',
        {
          target_academic_year_grade_ids: [AYG_2],
          subject_ids: [SUB_MATH, SUB_ENG],
          mode: 'replace',
          confirm_replace: false,
        },
      );
      assert.equal(noConfirm.status, 400);

      const confirmed = await httpJson(
        server,
        'POST',
        '/api/v1/academic/year-grades/subjects/bulk',
        'admin-token',
        {
          target_academic_year_grade_ids: [AYG_2],
          subject_ids: [SUB_MATH, SUB_ENG],
          mode: 'replace',
          confirm_replace: true,
        },
      );
      assert.equal(confirmed.status, 201);
      assert.equal(confirmed.data.data.removed_count, 3);
    });

    await test('ALLOC-01: Cross-class teacher allocation (Anuj Saxena across 5 class-section-subject combinations)', async () => {
      const findAygs = (aygId: string, subjectId: string) =>
        Array.from(aygsStore.values()).find(
          (a) => a.academic_year_grade_id === aygId && a.subject_id === subjectId && a.is_active,
        )!.academic_year_grade_subject_id;

      const combos = [
        { section_id: SEC_1A, aygs_id: findAygs(AYG_1, SUB_MATH) },
        { section_id: SEC_1B, aygs_id: findAygs(AYG_1, SUB_MATH) },
        { section_id: SEC_5C, aygs_id: findAygs(AYG_5, SUB_SCI) },
        { section_id: SEC_9B, aygs_id: findAygs(AYG_9, SUB_SCI) },
        { section_id: SEC_9C, aygs_id: findAygs(AYG_9, SUB_MATH) },
      ];

      const createdIds: string[] = [];
      for (const c of combos) {
        const res = await httpJson(
          server,
          'POST',
          '/api/v1/academic/faculty-assignments',
          'admin-token',
          {
            section_id: c.section_id,
            academic_year_grade_subject_id: c.aygs_id,
            staff_id: STAFF_ANUJ,
            assignment_role: 'primary',
          },
        );
        assert.equal(res.status, 201);
        createdIds.push(res.data.data.faculty_assignment_id);
      }

      const activeForAnuj = Array.from(assignStore.values()).filter(
        (a) => a.staff_id === STAFF_ANUJ && a.is_active,
      );
      assert.equal(activeForAnuj.length, 5);

      // Removing a subject linked to an active assignment must be blocked (409)
      const remBlocked = await httpJson(
        server,
        'DELETE',
        `/api/v1/academic/year-grades/${AYG_1}/subjects/${combos[0].aygs_id}`,
        'admin-token',
      );
      assert.equal(remBlocked.status, 409);

      // Removing one assignment leaves the other 4 intact
      const delOne = await httpJson(
        server,
        'DELETE',
        `/api/v1/academic/faculty-assignments/${createdIds[0]}`,
        'admin-token',
      );
      assert.equal(delOne.status, 200);
      const remainingForAnuj = Array.from(assignStore.values()).filter(
        (a) => a.staff_id === STAFF_ANUJ && a.is_active,
      );
      assert.equal(remainingForAnuj.length, 4);
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
