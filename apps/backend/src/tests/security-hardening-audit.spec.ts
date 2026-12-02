import assert from 'assert';
import http from 'http';
import { AddressInfo } from 'net';
import { app } from '../app';
import { NativeJwt, NativePassword } from '../auth/crypto.utils';
import { UserPolicy } from '../modules/user-management/policies/user.policy';
import { PERMISSIONS } from '../rbac/permissions';
import { checkPermission } from '../rbac/rbac.middleware';
import { UserRoleService } from '../modules/user-management/services/user-role.service';
import { UserRepository } from '../modules/user-management/repositories/user.repository';
import { RoleRepository } from '../modules/user-management/repositories/role.repository';
import { StudentController } from '../modules/student-management/controllers/student.controller';
import { StudentService } from '../modules/student-management/services/student.service';
import { AdmissionController } from '../modules/admission-management/controllers/admission.controller';

async function httpRequest(
  baseUrl: string,
  path: string,
  method = 'GET',
  headers: Record<string, string> = {},
  body?: unknown,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const url = new URL(`${baseUrl}${path}`);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      url,
      {
        method,
        headers: {
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload).toString(),
              }
            : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve({
              status: res.statusCode || 0,
              headers: res.headers,
              body: data ? JSON.parse(data) : null,
            });
          } catch {
            resolve({ status: res.statusCode || 0, headers: res.headers, body: data });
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

  async function test(id: string, name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  [PASS] ${id}: ${name}`);
      passed += 1;
    } catch (err: any) {
      console.error(`  [FAIL] ${id}: ${name} -> ${err?.message || err}`);
      failed += 1;
    }
  }

  console.log('\n=== EduLyfe ERP Security & RBAC Hardening Suite ===');

  await test('SEC-01', 'NativePassword.compare rejects plaintext/unhashed passwords', async () => {
    const match = await NativePassword.compare('PlaintextPass123', 'PlaintextPass123');
    assert.strictEqual(match, false, 'Plaintext fallback must be disabled');
    const hashed = await NativePassword.hash('SecurePass#123');
    assert.strictEqual(await NativePassword.compare('SecurePass#123', hashed), true);
    assert.strictEqual(await NativePassword.compare('WrongPass', hashed), false);
  });

  await test('SEC-02', 'NativeJwt.verify rejects alg:none and invalid signatures', () => {
    const secret = 'test-secret-key';
    const valid = NativeJwt.sign({ sub: 'u1' }, secret, 60);
    const decoded = NativeJwt.verify(valid, secret);
    assert.strictEqual(decoded.sub, 'u1');

    const parts = valid.split('.');
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    assert.throws(
      () => NativeJwt.verify(`${algNoneHeader}.${parts[1]}.${parts[2]}`, secret),
      /Unsupported JWT algorithm|Invalid JWT signature/,
    );
    assert.throws(
      () => NativeJwt.verify(`${parts[0]}.${parts[1]}.tampered`, secret),
      /Invalid JWT signature/,
    );
  });

  await test(
    'SEC-03',
    'UserPolicy restricts user & role management to ADMIN_DASHBOARD_VIEW',
    () => {
      assert.strictEqual(UserPolicy.canView(), PERMISSIONS.ADMIN_DASHBOARD_VIEW);
      assert.strictEqual(UserPolicy.canCreate(), PERMISSIONS.ADMIN_DASHBOARD_VIEW);
      assert.strictEqual(UserPolicy.canUpdate(), PERMISSIONS.ADMIN_DASHBOARD_VIEW);
      assert.strictEqual(UserPolicy.canManageRoles(), PERMISSIONS.ADMIN_DASHBOARD_VIEW);

      // Verify a TEACHER / FRONT_OFFICE user is rejected by checkPermission(UserPolicy.canManageRoles())
      const mw = checkPermission(UserPolicy.canManageRoles());
      let status = 200;
      const req: any = {
        context: {
          user: {
            id: 'u-teacher',
            email: 't@school.edu',
            roles: ['TEACHER'],
            permissions: ['admission.review'],
          },
        },
        headers: {},
      };
      const res: any = {
        status(code: number) {
          status = code;
          return this;
        },
        json(payload: any) {
          return payload;
        },
      };
      let nextCalled = false;
      mw(req, res, () => {
        nextCalled = true;
      });
      assert.strictEqual(nextCalled, false, 'Teacher must not pass UserPolicy.canManageRoles()');
      assert.strictEqual(status, 403);
    },
  );

  await test(
    'SEC-04',
    'UserRoleService blocks cross-tenant and non-SUPERADMIN privilege escalation',
    async () => {
      const origFindUser = UserRepository.findById;
      const origFindRole = RoleRepository.findById;
      try {
        UserRepository.findById = async () => ({ user_id: 'target-1', org_id: 'org-A' }) as any;
        RoleRepository.findById = async () =>
          ({ role_id: 'role-sa', role_name: 'SUPERADMIN' }) as any;

        // Non-SUPERADMIN trying to assign SUPERADMIN in same org -> 403
        await assert.rejects(
          () =>
            UserRoleService.assignRole(
              'target-1',
              { role_id: 'role-sa' },
              { id: 'admin-1', org_id: 'org-A', roles: ['ADMIN'] },
            ),
          (err: any) => err.statusCode === 403 && err.code === 'FORBIDDEN_ESCALATION',
        );

        // Cross-tenant admin trying to assign role -> 403
        RoleRepository.findById = async () => ({ role_id: 'role-t', role_name: 'TEACHER' }) as any;
        await assert.rejects(
          () =>
            UserRoleService.assignRole(
              'target-1',
              { role_id: 'role-t' },
              { id: 'admin-2', org_id: 'org-B', roles: ['ADMIN'] },
            ),
          (err: any) => err.statusCode === 403 && err.code === 'FORBIDDEN_CROSS_TENANT',
        );
      } finally {
        UserRepository.findById = origFindUser;
        RoleRepository.findById = origFindRole;
      }
    },
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await test(
      'SEC-05',
      'Razorpay /create-order and /webhook/recover reject unauthenticated requests (401)',
      async () => {
        const orderRes = await httpRequest(
          baseUrl,
          '/api/create-order',
          'POST',
          {},
          { amount: 100 },
        );
        assert.strictEqual(
          orderRes.status,
          401,
          `Expected 401 on /api/create-order, got ${orderRes.status}`,
        );

        const recRes = await httpRequest(baseUrl, '/api/razorpay/webhook/recover', 'POST', {}, {});
        assert.strictEqual(
          recRes.status,
          401,
          `Expected 401 on /api/razorpay/webhook/recover, got ${recRes.status}`,
        );
      },
    );

    await test(
      'SEC-06',
      'CORS rejects arbitrary evil.netlify.app and allows configured production origin',
      async () => {
        const evilRes = await httpRequest(baseUrl, '/health', 'GET', {
          Origin: 'https://evil-attacker.netlify.app',
        });
        assert.strictEqual(evilRes.headers['access-control-allow-origin'], undefined);

        const goodRes = await httpRequest(baseUrl, '/health', 'GET', {
          Origin: 'https://edutrackcom.netlify.app',
        });
        assert.strictEqual(
          goodRes.headers['access-control-allow-origin'],
          'https://edutrackcom.netlify.app',
        );
      },
    );

    await test(
      'SEC-07',
      'POST /api/academic-years rejects unauthenticated calls (401)',
      async () => {
        const res = await httpRequest(
          baseUrl,
          '/api/academic-years',
          'POST',
          {},
          {
            academic_year_name: '2027-2028',
            start_date: '2027-04-01',
            end_date: '2028-03-31',
          },
        );
        assert.strictEqual(res.status, 401);
      },
    );

    await test(
      'SEC-08',
      'StudentController.getById blocks cross-tenant and other-student IDOR (403)',
      async () => {
        const origGetStudent = StudentService.getStudentById;
        try {
          StudentService.getStudentById = async () =>
            ({ student_id: 'stu-2', org_id: 'org-A', user_id: 'user-stu-2' }) as any;

          let status1 = 200;
          let body1: any = null;
          await StudentController.getById(
            {
              params: { id: 'stu-2' },
              context: { user: { id: 'user-stu-1', org_id: 'org-A', roles: ['STUDENT'] } },
            } as any,
            {
              status(code: number) {
                status1 = code;
                return this;
              },
              json(payload: any) {
                body1 = payload;
                return this;
              },
            } as any,
          );
          assert.strictEqual(status1, 403);
          assert.strictEqual(body1.code, 'FORBIDDEN_STUDENT_OWNERSHIP');

          let status2 = 200;
          let body2: any = null;
          await StudentController.getById(
            {
              params: { id: 'stu-2' },
              context: { user: { id: 'admin-B', org_id: 'org-B', roles: ['ADMIN'] } },
            } as any,
            {
              status(code: number) {
                status2 = code;
                return this;
              },
              json(payload: any) {
                body2 = payload;
                return this;
              },
            } as any,
          );
          assert.strictEqual(status2, 403);
          assert.strictEqual(body2.code, 'FORBIDDEN_CROSS_TENANT');
        } finally {
          StudentService.getStudentById = origGetStudent;
        }
      },
    );

    await test(
      'SEC-09',
      'Helpdesk admin config routes reject PARENT/STUDENT via ADMIN_DASHBOARD_VIEW (403)',
      () => {
        const mw = checkPermission(PERMISSIONS.ADMIN_DASHBOARD_VIEW);
        let status = 200;
        let nextCalled = false;
        mw(
          {
            context: {
              user: {
                id: 'p-1',
                email: 'p@test.local',
                roles: ['PARENT'],
                permissions: ['DASHBOARD_VIEW_PARENT'],
              },
            },
            headers: {},
          } as any,
          {
            status(code: number) {
              status = code;
              return this;
            },
            json(p: any) {
              return p;
            },
          } as any,
          () => {
            nextCalled = true;
          },
        );
        assert.strictEqual(nextCalled, false);
        assert.strictEqual(status, 403);
      },
    );

    await test(
      'SEC-10',
      'AdmissionController.create HTTP 500 does not leak stack traces',
      async () => {
        let status = 200;
        let body: any = null;
        await AdmissionController.create(
          { body: null } as any,
          {
            status(code: number) {
              status = code;
              return this;
            },
            json(payload: any) {
              body = payload;
              return this;
            },
          } as any,
        );
        if (status === 500) {
          assert.strictEqual(body.stack, undefined, 'HTTP 500 must never expose stack trace');
        }
      },
    );

    await test(
      'PERF-01',
      '20 concurrent /api/health/liveness requests complete with 0 errors and <500ms P95',
      async () => {
        const timings: number[] = [];
        const results = await Promise.all(
          Array.from({ length: 20 }).map(async () => {
            const start = Date.now();
            const res = await httpRequest(baseUrl, '/api/health/liveness', 'GET');
            timings.push(Date.now() - start);
            return res.status;
          }),
        );
        assert(
          results.every((s) => s === 200),
          'All 20 concurrent liveness requests must return 200',
        );
        timings.sort((a, b) => a - b);
        const p50 = timings[Math.floor(timings.length * 0.5)];
        const p95 = timings[Math.floor(timings.length * 0.95)];
        console.log(`    [PERF-01 Metrics] 20 concurrent requests -> P50=${p50}ms, P95=${p95}ms`);
        assert(p95 < 500, `Expected P95 < 500ms, got ${p95}ms`);
      },
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
