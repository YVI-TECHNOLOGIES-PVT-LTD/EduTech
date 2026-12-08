import assert from 'node:assert/strict';
import http from 'node:http';
import prisma from '../../../lib/prismaClient';
import { app } from '../../../app';
import { sessionService, SessionService } from '../../../auth/session.service';
import { generateNextSectionNames, indexToAlphabetical } from '../utils/section-sequence.util';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const AY_2026 = '33333333-3333-4333-8333-333333333333';
const AYG_1 = '44444444-4444-4444-8444-444444444444';
const AYG_2 = '55555555-5555-4555-8555-555555555555';
const AYG_3 = '66666666-6666-4666-8666-666666666666';
const AYG_OTHER_ORG = '77777777-7777-4777-8777-777777777777';
const ADMIN_USER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PARENT_USER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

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
  const sectionsStore = new Map<string, any>();
  const enrollmentsCountBySection = new Map<string, number>();
  const timetableCountBySection = new Map<string, number>();
  let idSeq = 1;
  let forceFailOnSectionName: string | null = null;

  const yearGradesMap = new Map<string, any>([
    [
      AYG_1,
      {
        academic_year_grade_id: AYG_1,
        academic_year_id: AY_2026,
        grade_id: 'g1',
        academic_years: {
          academic_year_id: AY_2026,
          org_id: ORG_A,
          academic_year_name: '2026-2027',
        },
        grades: { grade_id: 'g1', grade_name: 'Grade 1', grade_code: 'G1' },
      },
    ],
    [
      AYG_2,
      {
        academic_year_grade_id: AYG_2,
        academic_year_id: AY_2026,
        grade_id: 'g2',
        academic_years: {
          academic_year_id: AY_2026,
          org_id: ORG_A,
          academic_year_name: '2026-2027',
        },
        grades: { grade_id: 'g2', grade_name: 'Grade 2', grade_code: 'G2' },
      },
    ],
    [
      AYG_3,
      {
        academic_year_grade_id: AYG_3,
        academic_year_id: AY_2026,
        grade_id: 'g3',
        academic_years: {
          academic_year_id: AY_2026,
          org_id: ORG_A,
          academic_year_name: '2026-2027',
        },
        grades: { grade_id: 'g3', grade_name: 'Grade 3', grade_code: 'G3' },
      },
    ],
    [
      AYG_OTHER_ORG,
      {
        academic_year_grade_id: AYG_OTHER_ORG,
        academic_year_id: 'ay-org-b',
        grade_id: 'gb1',
        academic_years: {
          academic_year_id: 'ay-org-b',
          org_id: ORG_B,
          academic_year_name: '2026-2027',
        },
        grades: { grade_id: 'gb1', grade_name: 'Grade 1', grade_code: 'G1' },
      },
    ],
  ]);

  const enrichSection = (s: any) => ({
    ...s,
    academic_year_grades: yearGradesMap.get(s.academic_year_grade_id),
    staff: null,
    _count: { student_enrollments: enrollmentsCountBySection.get(s.section_id) || 0 },
  });

  // Stub auth session verification
  (sessionService as any).validateSession = async (token: string) => {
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
    if (token === 'parent-token') {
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
    }
    throw new Error('Invalid token');
  };

  // Stub Prisma models used by TenantMiddleware, SectionRepository & SectionService
  db.organizations = {
    findFirst: async ({ where }: any) => ({
      org_id: where?.org_id || ORG_A,
      status: 'active',
    }),
  };
  db.academic_year_grades = {
    findFirst: async ({ where }: any) => {
      const yg = yearGradesMap.get(where?.academic_year_grade_id);
      if (!yg) return null;
      if (
        where?.academic_years?.org_id &&
        yg.academic_years.org_id !== where.academic_years.org_id
      ) {
        return null;
      }
      return { ...yg, sections: [] };
    },
  };

  let txLock = Promise.resolve();
  const buildSectionsModel = (targetMap: Map<string, any>) => ({
    findFirst: async ({ where }: any) => {
      for (const s of targetMap.values()) {
        const yg = yearGradesMap.get(s.academic_year_grade_id);
        if (where?.academic_year_grades?.academic_years?.org_id) {
          if (
            !yg ||
            yg.academic_years.org_id !== where.academic_year_grades.academic_years.org_id
          ) {
            continue;
          }
        }
        if (where?.section_id && s.section_id !== where.section_id) continue;
        if (
          where?.academic_year_grade_id &&
          s.academic_year_grade_id !== where.academic_year_grade_id
        ) {
          continue;
        }
        if (where?.section_name?.equals) {
          if (s.section_name.toLowerCase() !== where.section_name.equals.toLowerCase()) continue;
        }
        return enrichSection(s);
      }
      return null;
    },
    findMany: async ({ where }: any) => {
      const list = Array.from(targetMap.values()).filter((s) => {
        const yg = yearGradesMap.get(s.academic_year_grade_id);
        if (where?.academic_year_grades?.academic_years?.org_id) {
          if (
            !yg ||
            yg.academic_years.org_id !== where.academic_year_grades.academic_years.org_id
          ) {
            return false;
          }
        }
        if (
          where?.academic_year_grade_id &&
          s.academic_year_grade_id !== where.academic_year_grade_id
        ) {
          return false;
        }
        return true;
      });
      list.sort((a, b) => a.section_name.localeCompare(b.section_name));
      return list.map(enrichSection);
    },
    count: async ({ where }: any) => {
      return Array.from(targetMap.values()).filter((s) => {
        if (
          where?.academic_year_grade_id &&
          s.academic_year_grade_id !== where.academic_year_grade_id
        ) {
          return false;
        }
        return true;
      }).length;
    },
    create: async ({ data }: any) => {
      if (forceFailOnSectionName && data.section_name === forceFailOnSectionName) {
        throw new Error(`Simulated DB write failure on ${data.section_name}`);
      }
      for (const existing of targetMap.values()) {
        if (
          existing.academic_year_grade_id === data.academic_year_grade_id &&
          existing.section_name.toLowerCase() === data.section_name.toLowerCase()
        ) {
          throw new Error(
            `Unique constraint failed on (${data.academic_year_grade_id}, ${data.section_name})`,
          );
        }
      }
      const section_id = `sec-${String(idSeq++).padStart(4, '0')}`;
      const record = {
        section_id,
        academic_year_grade_id: data.academic_year_grade_id,
        section_name: data.section_name,
        class_teacher_id: data.class_teacher_id || null,
        room_no: data.room_no || null,
        capacity: data.capacity ?? null,
        is_active: data.is_active !== undefined ? data.is_active : true,
        created_at: new Date(),
        updated_at: new Date(),
      };
      targetMap.set(section_id, record);
      return enrichSection(record);
    },
    update: async ({ where, data }: any) => {
      const existing = targetMap.get(where.section_id);
      if (!existing) return null;
      const updated = { ...existing, ...data, updated_at: new Date() };
      targetMap.set(where.section_id, updated);
      return enrichSection(updated);
    },
    delete: async ({ where }: any) => {
      const existing = targetMap.get(where.section_id);
      targetMap.delete(where.section_id);
      return existing;
    },
  });

  db.sections = buildSectionsModel(sectionsStore);
  db.student_enrollments = {
    count: async ({ where }: any) => enrollmentsCountBySection.get(where?.section_id) || 0,
  };
  db.timetable_entries = {
    count: async ({ where }: any) => timetableCountBySection.get(where?.section_id) || 0,
  };
  db.classroom_sessions = { count: async () => 0 };
  db.section_subject_faculty_assignments = { count: async () => 0 };
  db.assessments = { count: async () => 0 };

  db.$transaction = async (fn: any) => {
    const run = async () => {
      const snapshot = new Map<string, any>();
      for (const [k, v] of sectionsStore.entries()) {
        snapshot.set(k, { ...v });
      }
      const tx = {
        sections: buildSectionsModel(snapshot),
        $queryRawUnsafe: async () => [],
      };
      const result = await fn(tx);
      sectionsStore.clear();
      for (const [k, v] of snapshot.entries()) {
        sectionsStore.set(k, v);
      }
      return result;
    };
    const next = txLock.then(run, run);
    txLock = next.catch(() => {});
    return next;
  };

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
    await test('SEQ-01: Alphabetical sequence generator (A..Z, AA, AB, gaps, custom names)', () => {
      assert.deepEqual(generateNextSectionNames([], 4), ['A', 'B', 'C', 'D']);
      assert.deepEqual(generateNextSectionNames(['A'], 1), ['B']);
      assert.deepEqual(generateNextSectionNames(['A', 'B', 'C'], 2), ['D', 'E']);
      assert.deepEqual(generateNextSectionNames(['A', 'C'], 2), ['D', 'E']);
      assert.deepEqual(generateNextSectionNames(['Y', 'Z'], 3), ['AA', 'AB', 'AC']);
      assert.deepEqual(generateNextSectionNames(['ALPHA', 'A'], 2), ['B', 'C']);
      assert.equal(indexToAlphabetical(25), 'Z');
      assert.equal(indexToAlphabetical(26), 'AA');
      assert.equal(indexToAlphabetical(27), 'AB');
    });

    await test('SINGLE-01: Create single sections sequentially, reject duplicate, invalid grade, and PARENT role', async () => {
      const resA = await httpJson(server, 'POST', '/api/v1/academic/sections', 'admin-token', {
        academic_year_grade_id: AYG_1,
        section_name: 'A',
        capacity: 40,
      });
      assert.equal(resA.status, 201);
      assert.equal(resA.data.data.section_name, 'A');
      assert.equal(resA.data.data.grade_name, 'Grade 1');

      const resB = await httpJson(server, 'POST', '/api/v1/academic/sections', 'admin-token', {
        academic_year_grade_id: AYG_1,
        section_name: 'B',
        capacity: 40,
      });
      assert.equal(resB.status, 201);
      assert.equal(resB.data.data.section_name, 'B');

      const resDup = await httpJson(server, 'POST', '/api/v1/academic/sections', 'admin-token', {
        academic_year_grade_id: AYG_1,
        section_name: 'a',
      });
      assert.equal(resDup.status, 409);

      const resOtherOrg = await httpJson(
        server,
        'POST',
        '/api/v1/academic/sections',
        'admin-token',
        {
          academic_year_grade_id: AYG_OTHER_ORG,
          section_name: 'A',
        },
      );
      assert.equal(resOtherOrg.status, 404);

      const resParent = await httpJson(
        server,
        'POST',
        '/api/v1/academic/sections',
        'parent-token',
        {
          academic_year_grade_id: AYG_1,
          section_name: 'C',
        },
      );
      assert.equal(resParent.status, 403);
    });

    await test('BULK-01: Preview next names and bulk create sections atomically', async () => {
      const previewRes = await httpJson(
        server,
        'GET',
        `/api/v1/academic/sections/next-names?academic_year_grade_id=${AYG_1}&count=3`,
        'admin-token',
      );
      assert.equal(previewRes.status, 200);
      assert.deepEqual(previewRes.data.data.next_names, ['C', 'D', 'E']);

      const bulkRes = await httpJson(
        server,
        'POST',
        '/api/v1/academic/sections/bulk',
        'admin-token',
        {
          academic_year_grade_id: AYG_1,
          count: 3,
          capacity: 35,
        },
      );
      assert.equal(bulkRes.status, 201);
      assert.equal(bulkRes.data.data.created_count, 3);
      assert.deepEqual(
        bulkRes.data.data.sections.map((s: any) => s.section_name),
        ['C', 'D', 'E'],
      );
    });

    await test('BULK-02: Beyond Z (AA, AB) and gap handling without overwriting existing sections', async () => {
      // Seed Y, Z in AYG_2
      await httpJson(server, 'POST', '/api/v1/academic/sections', 'admin-token', {
        academic_year_grade_id: AYG_2,
        section_name: 'Y',
      });
      await httpJson(server, 'POST', '/api/v1/academic/sections', 'admin-token', {
        academic_year_grade_id: AYG_2,
        section_name: 'Z',
      });
      const bulkBeyondZ = await httpJson(
        server,
        'POST',
        '/api/v1/academic/sections/bulk',
        'admin-token',
        { academic_year_grade_id: AYG_2, count: 2 },
      );
      assert.equal(bulkBeyondZ.status, 201);
      assert.deepEqual(
        bulkBeyondZ.data.data.sections.map((s: any) => s.section_name),
        ['AA', 'AB'],
      );

      // Gap test on AYG_3: A and C exist -> next 2 should be D, E
      await httpJson(server, 'POST', '/api/v1/academic/sections', 'admin-token', {
        academic_year_grade_id: AYG_3,
        section_name: 'A',
      });
      await httpJson(server, 'POST', '/api/v1/academic/sections', 'admin-token', {
        academic_year_grade_id: AYG_3,
        section_name: 'C',
      });
      const bulkGap = await httpJson(
        server,
        'POST',
        '/api/v1/academic/sections/bulk',
        'admin-token',
        { academic_year_grade_id: AYG_3, count: 2 },
      );
      assert.equal(bulkGap.status, 201);
      assert.deepEqual(
        bulkGap.data.data.sections.map((s: any) => s.section_name),
        ['D', 'E'],
      );
    });

    await test('BULK-03: Validation, atomic rollback on failure, and concurrent bulk safety', async () => {
      const invalidCount = await httpJson(
        server,
        'POST',
        '/api/v1/academic/sections/bulk',
        'admin-token',
        { academic_year_grade_id: AYG_3, count: 0 },
      );
      assert.equal(invalidCount.status, 400);

      const beforeCount = Array.from(sectionsStore.values()).filter(
        (s) => s.academic_year_grade_id === AYG_3,
      ).length;

      // Force failure on second generated section ('G') after 'F'
      forceFailOnSectionName = 'G';
      const failedBulk = await httpJson(
        server,
        'POST',
        '/api/v1/academic/sections/bulk',
        'admin-token',
        { academic_year_grade_id: AYG_3, count: 3 },
      );
      forceFailOnSectionName = null;
      assert.equal(failedBulk.status, 500);

      const afterFailCount = Array.from(sectionsStore.values()).filter(
        (s) => s.academic_year_grade_id === AYG_3,
      ).length;
      assert.equal(
        afterFailCount,
        beforeCount,
        'Transaction rollback should leave zero partial writes',
      );

      // Concurrent bulk requests should serialize and never create duplicates
      const [c1, c2] = await Promise.all([
        httpJson(server, 'POST', '/api/v1/academic/sections/bulk', 'admin-token', {
          academic_year_grade_id: AYG_3,
          count: 2,
        }),
        httpJson(server, 'POST', '/api/v1/academic/sections/bulk', 'admin-token', {
          academic_year_grade_id: AYG_3,
          count: 2,
        }),
      ]);
      assert.equal(c1.status, 201);
      assert.equal(c2.status, 201);
      const names1 = c1.data.data.sections.map((s: any) => s.section_name);
      const names2 = c2.data.data.sections.map((s: any) => s.section_name);
      assert.deepEqual(names1, ['F', 'G']);
      assert.deepEqual(names2, ['H', 'I']);
    });

    await test('DEL-01: Dependency protection on delete & safe deactivation via PATCH', async () => {
      const sectionA = Array.from(sectionsStore.values()).find(
        (s) => s.academic_year_grade_id === AYG_1 && s.section_name === 'A',
      );
      assert.ok(sectionA);
      enrollmentsCountBySection.set(sectionA.section_id, 5);

      const delBlocked = await httpJson(
        server,
        'DELETE',
        `/api/v1/academic/sections/${sectionA.section_id}`,
        'admin-token',
      );
      assert.equal(delBlocked.status, 409);

      const deactivateRes = await httpJson(
        server,
        'PATCH',
        `/api/v1/academic/sections/${sectionA.section_id}`,
        'admin-token',
        { is_active: false, capacity: 45 },
      );
      assert.equal(deactivateRes.status, 200);
      assert.equal(deactivateRes.data.data.is_active, false);
      assert.equal(deactivateRes.data.data.capacity, 45);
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
