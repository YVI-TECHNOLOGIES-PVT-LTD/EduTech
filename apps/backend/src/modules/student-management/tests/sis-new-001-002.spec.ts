import assert from 'node:assert/strict';
import http from 'node:http';
import prisma from '../../../lib/prismaClient';
import { app } from '../../../app';
import { sessionService, SessionService } from '../../../auth/session.service';
import { StorageService } from '../../../services/storage.service';
import { ParentPortalRepository } from '../../parent-management/repositories/parent-portal.repository';
import { AdmissionDocumentService } from '../../admission-management/services/admission.document.service';
import { StudentDocumentService } from '../services/student-document.service';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const PARENT_USER = '22222222-2222-4222-8222-222222222222';
const OTHER_PARENT_USER = '33333333-3333-4333-8333-333333333333';
const STAFF_USER = '44444444-4444-4444-8444-444444444444';
const CHILD_ID = '55555555-5555-4555-8555-555555555555';
const APP_ID = '66666666-6666-4666-8666-666666666666';
const PARENT_ROW_ID = '77777777-7777-4777-8777-777777777777';
const DOC_TYPE_BIRTH = '88888888-8888-4888-8888-888888888801';
const DOC_TYPE_OPT = '88888888-8888-4888-8888-888888888802';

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
  let studentState = {
    student_id: CHILD_ID,
    org_id: ORG_A,
    application_id: APP_ID,
    user_id: null,
    admission_no: 'ADM-2026-00001',
    first_name: 'Aarav',
    last_name: 'Mehta',
    dob: new Date('2015-05-10'),
    gender: 'male',
    nationality: 'Indian',
    admission_date: new Date('2026-04-01'),
    status: 'active',
  };
  let parentState = {
    parent_id: PARENT_ROW_ID,
    org_id: ORG_A,
    user_id: PARENT_USER,
    first_name: 'Ritu',
    last_name: 'Mehta',
    phone: '+919876543210',
    email: 'ritu@example.com',
    occupation: 'Architect',
  };
  let appState = {
    application_id: APP_ID,
    org_id: ORG_A,
    nationality: 'Indian',
    previous_school_name: 'Sunrise School',
    previous_school_board: 'CBSE',
    previous_grade: 'Grade 4',
    previous_school_year: '2025-2026',
  };

  const docTypes = [
    {
      document_type_id: DOC_TYPE_BIRTH,
      org_id: ORG_A,
      document_name: 'Birth Certificate',
      description: 'Official municipal birth certificate',
      is_mandatory: true,
      is_active: true,
      display_order: 1,
    },
    {
      document_type_id: DOC_TYPE_OPT,
      org_id: ORG_A,
      document_name: 'Transfer Certificate',
      description: 'Optional if first-time admission',
      is_mandatory: false,
      is_active: true,
      display_order: 2,
    },
  ];
  const docsStore = new Map<string, any>();

  (sessionService as any).validateSession = async (token: string) => {
    if (token === 'parent-token') {
      return {
        id: PARENT_USER,
        email: 'ritu@example.com',
        org_id: ORG_A,
        school_id: ORG_A,
        full_name: 'Ritu Mehta',
        roles: ['PARENT'],
        permissions: SessionService.derivePermissions(['PARENT'], false),
        login_status: 'APPROVED',
      };
    }
    if (token === 'other-parent-token') {
      return {
        id: OTHER_PARENT_USER,
        email: 'other@example.com',
        org_id: ORG_A,
        school_id: ORG_A,
        full_name: 'Other Parent',
        roles: ['PARENT'],
        permissions: SessionService.derivePermissions(['PARENT'], false),
        login_status: 'APPROVED',
      };
    }
    return {
      id: STAFF_USER,
      email: 'admin@school.edu',
      org_id: ORG_A,
      school_id: ORG_A,
      full_name: 'Admin Staff',
      roles: ['ADMIN'],
      permissions: SessionService.derivePermissions(['ADMIN'], false),
      login_status: 'APPROVED',
    };
  };

  db.organizations = {
    findFirst: async () => ({ org_id: ORG_A, status: 'active' }),
  };
  db.students = {
    findFirst: async ({ where }: any) => {
      if (where?.student_id === CHILD_ID && (!where?.org_id || where.org_id === ORG_A)) {
        return { ...studentState };
      }
      return null;
    },
    update: async ({ where, data }: any) => {
      if (where.student_id === CHILD_ID) {
        studentState = { ...studentState, ...data };
      }
      return { ...studentState };
    },
  };
  db.parents = {
    findFirst: async ({ where }: any) => {
      if (where?.user_id === PARENT_USER) return { ...parentState };
      return null;
    },
    update: async ({ data }: any) => {
      parentState = { ...parentState, ...data };
      return { ...parentState };
    },
  };
  db.admissions_applications = {
    findFirst: async ({ where }: any) => {
      if (where?.application_id === APP_ID) return { ...appState };
      return null;
    },
    update: async ({ data }: any) => {
      appState = { ...appState, ...data };
      return { ...appState };
    },
  };
  db.document_types = {
    findMany: async () => docTypes,
    findFirst: async ({ where }: any) =>
      docTypes.find((d) => d.document_type_id === where?.document_type_id) || null,
  };
  db.admission_documents = {
    findMany: async ({ where }: any) =>
      Array.from(docsStore.values()).filter((d) => d.application_id === where?.application_id),
    findFirst: async ({ where }: any) => {
      const rec = docsStore.get(where?.document_id);
      if (!rec) return null;
      if (where?.application_id && rec.application_id !== where.application_id) return null;
      return rec;
    },
  };
  db.$transaction = async (fn: any) => fn(db);

  (ParentPortalRepository as any).studentExistsInOrg = async (orgId: string, childId: string) =>
    orgId === ORG_A && childId === CHILD_ID;
  (ParentPortalRepository as any).resolveAuthorizedParentRecords = async (
    orgId: string,
    userId: string,
  ) => {
    if (orgId !== ORG_A) return [];
    if (userId === PARENT_USER) return [{ parent_id: PARENT_ROW_ID }];
    if (userId === OTHER_PARENT_USER) return [{ parent_id: 'other-parent-row' }];
    return [];
  };
  (ParentPortalRepository as any).findAuthorizedChildren = async (
    _orgId: string,
    parentIds: string[],
  ) => {
    if (!parentIds.includes(PARENT_ROW_ID)) return [];
    return [
      {
        student_id: studentState.student_id,
        org_id: ORG_A,
        application_id: APP_ID,
        user_id: null,
        avatar_url: null,
        admission_no: studentState.admission_no,
        first_name: studentState.first_name,
        last_name: studentState.last_name,
        full_name: [studentState.first_name, studentState.last_name].filter(Boolean).join(' '),
        dob: studentState.dob ? studentState.dob.toISOString() : null,
        gender: studentState.gender,
        admission_date: studentState.admission_date.toISOString(),
        student_status: studentState.status,
        relationship: 'mother',
        is_primary_contact: true,
        enrollments: [],
      },
    ];
  };
  (ParentPortalRepository as any).findLinkedChildById = async (
    _orgId: string,
    userId: string,
    _email: string | null | undefined,
    childId: string,
  ) => {
    if (userId !== PARENT_USER || childId !== CHILD_ID) return null;
    return {
      student_id: studentState.student_id,
      org_id: ORG_A,
      application_id: APP_ID,
      user_id: null,
      avatar_url: null,
      admission_no: studentState.admission_no,
      first_name: studentState.first_name,
      last_name: studentState.last_name,
      full_name: [studentState.first_name, studentState.last_name].filter(Boolean).join(' '),
      dob: studentState.dob ? studentState.dob.toISOString() : null,
      gender: studentState.gender,
      admission_date: studentState.admission_date.toISOString(),
      student_status: studentState.status,
      relationship: 'mother',
      is_primary_contact: true,
      enrollments: [],
    };
  };
  (ParentPortalRepository as any).getOrganizationMeta = async () => ({
    org_id: ORG_A,
    org_name: 'EduLyfe School',
    board_affiliation: 'CBSE',
  });
  (ParentPortalRepository as any).findSectionFaculty = async () => [];
  (ParentPortalRepository as any).findChildSubjects = async () => [];

  (StorageService as any).getSignedUrl = async ({ path }: any) => ({
    signedUrl: `https://signed.local/${encodeURIComponent(path)}`,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  });
  (AdmissionDocumentService as any).verifyDocument = async (
    documentId: string,
    verifiedBy: string | null,
    dto: any,
  ) => {
    const existing = docsStore.get(documentId);
    const updated = {
      ...existing,
      verify_status: dto.verify_status,
      verification_remarks: dto.verification_remarks || null,
      verified_by: verifiedBy,
      verified_at: new Date(),
    };
    docsStore.set(documentId, updated);
    return updated;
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
    await test('NEW001-01: Mandatory, optional, conditional & read-only field validation + partial updates', async () => {
      // Blank first_name rejected
      const blankFirst = await httpJson(
        server,
        'PATCH',
        `/api/v1/parent/children/${CHILD_ID}/profile`,
        'parent-token',
        { first_name: '   ' },
      );
      assert.equal(blankFirst.status, 400);

      // Future DOB rejected
      const futureDob = await httpJson(
        server,
        'PATCH',
        `/api/v1/parent/children/${CHILD_ID}/profile`,
        'parent-token',
        { dob: '2099-01-01' },
      );
      assert.equal(futureDob.status, 400);

      // Conditional: previous_school_board without previous_school_name rejected
      const condFail = await httpJson(
        server,
        'PATCH',
        `/api/v1/parent/children/${CHILD_ID}/profile`,
        'parent-token',
        { previous_school_name: '', previous_school_board: 'ICSE' },
      );
      assert.equal(condFail.status, 400);

      // Read-only field admission_no rejected (.strict())
      const readOnlyFail = await httpJson(
        server,
        'PATCH',
        `/api/v1/parent/children/${CHILD_ID}/profile`,
        'parent-token',
        { admission_no: 'HACKED-001' },
      );
      assert.equal(readOnlyFail.status, 400);

      // Partial update with empty optional nationality succeeds and preserves first_name & last_name
      const validPartial = await httpJson(
        server,
        'PATCH',
        `/api/v1/parent/children/${CHILD_ID}/profile`,
        'parent-token',
        { nationality: '', parent_occupation: 'Principal Architect' },
      );
      assert.equal(validPartial.status, 200);
      assert.equal(validPartial.data.data.child.first_name, 'Aarav');
      assert.equal(validPartial.data.data.child.last_name, 'Mehta');
      assert.equal(validPartial.data.data.child.guardian.occupation, 'Principal Architect');

      // Cross-parent access blocked
      const crossParent = await httpJson(
        server,
        'PATCH',
        `/api/v1/parent/children/${CHILD_ID}/profile`,
        'other-parent-token',
        { first_name: 'Tampered' },
      );
      assert.equal(crossParent.status, 403);
    });

    await test('NEW002-01: File validation, pending status, completion tracking, staff verify/reject & RBAC', async () => {
      // Invalid MIME type rejected
      assert.throws(() =>
        StudentDocumentService.validateUploadedFile({
          mimetype: 'application/x-msdownload',
          size: 1024,
        } as any),
      );
      // Oversized file rejected
      assert.throws(() =>
        StudentDocumentService.validateUploadedFile({
          mimetype: 'application/pdf',
          size: 15 * 1024 * 1024,
        } as any),
      );

      // Seed an uploaded pending birth certificate
      const docId = '99999999-9999-4999-8999-999999999901';
      docsStore.set(docId, {
        document_id: docId,
        application_id: APP_ID,
        document_type_id: DOC_TYPE_BIRTH,
        storage_path: `${ORG_A}/${APP_ID}/birth.pdf`,
        verify_status: 'pending',
        verification_remarks: null,
        original_file_name: 'birth.pdf',
        mime_type: 'application/pdf',
        file_size: BigInt(20480),
        uploaded_at: new Date(),
        verified_at: null,
      });

      const summaryBefore = await httpJson(
        server,
        'GET',
        `/api/v1/parent/children/${CHILD_ID}/documents`,
        'parent-token',
      );
      assert.equal(summaryBefore.status, 200);
      assert.equal(summaryBefore.data.data.completion.total_required, 1);
      assert.equal(summaryBefore.data.data.completion.uploaded_required, 1);
      assert.equal(summaryBefore.data.data.completion.verified_required, 0);
      assert.equal(summaryBefore.data.data.completion.outstanding_required, 1);

      // Parent cannot verify documents (403)
      const parentVerify = await httpJson(
        server,
        'PATCH',
        `/api/v1/students/documents/${docId}/verify`,
        'parent-token',
        { verify_status: 'verified' },
      );
      assert.equal(parentVerify.status, 403);

      // Rejecting without remarks fails (400)
      const rejectNoRemarks = await httpJson(
        server,
        'PATCH',
        `/api/v1/students/documents/${docId}/verify`,
        'staff-token',
        { verify_status: 'rejected', verification_remarks: '' },
      );
      assert.equal(rejectNoRemarks.status, 400);

      // Staff rejects with remarks -> Parent sees Rejected + remarks
      const staffReject = await httpJson(
        server,
        'PATCH',
        `/api/v1/students/documents/${docId}/verify`,
        'staff-token',
        { verify_status: 'rejected', verification_remarks: 'Scan is blurry, please re-upload' },
      );
      assert.equal(staffReject.status, 200);

      const summaryRejected = await httpJson(
        server,
        'GET',
        `/api/v1/parent/children/${CHILD_ID}/documents`,
        'parent-token',
      );
      assert.equal(summaryRejected.data.data.completion.rejected_required, 1);
      assert.equal(
        summaryRejected.data.data.documents[0].verification_remarks,
        'Scan is blurry, please re-upload',
      );

      // Staff verifies -> completion verified_required = 1, outstanding_required = 0
      const staffVerify = await httpJson(
        server,
        'PATCH',
        `/api/v1/students/documents/${docId}/verify`,
        'staff-token',
        { verify_status: 'verified' },
      );
      assert.equal(staffVerify.status, 200);

      const summaryVerified = await httpJson(
        server,
        'GET',
        `/api/v1/parent/children/${CHILD_ID}/documents`,
        'parent-token',
      );
      assert.equal(summaryVerified.data.data.completion.verified_required, 1);
      assert.equal(summaryVerified.data.data.completion.outstanding_required, 0);

      // Cross-parent signed URL blocked
      const crossSigned = await httpJson(
        server,
        'GET',
        `/api/v1/parent/children/${CHILD_ID}/documents/${docId}/signed-url`,
        'other-parent-token',
      );
      assert.equal(crossSigned.status, 403);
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
