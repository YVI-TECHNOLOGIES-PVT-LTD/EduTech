import assert from 'assert';
import prisma from '../../../lib/prismaClient';
import { StudentProfileAggregateService } from '../services/student-profile-aggregate.service';
import { StudentDocumentService } from '../services/student-document.service';
import { UserAvatarService } from '../../user-management/services/user-avatar.service';
import { StudentLedgerService } from '../../fees/services/StudentLedgerService';
import { StudentNotFoundError } from '../errors/student.errors';

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '624efc1b-4144-43a4-90b8-552d945cbef7';
const APP_ID = '22222222-2222-4222-8222-222222222222';
const ADDR_ID = '33333333-3333-4333-8333-333333333333';

function buildMockStudentRecord() {
  return {
    student_id: STUDENT_ID,
    org_id: ORG_ID,
    application_id: APP_ID,
    user_id: null,
    admission_no: 'ORG001_2027_000582',
    first_name: 'Hari',
    last_name: 'Madasu',
    dob: new Date('2015-05-10T00:00:00Z'),
    gender: 'male',
    admission_date: new Date('2026-04-01T00:00:00Z'),
    status: 'active',
    nationality: 'Indian',
    onboarding_status: 'completed',
    onboarding_started_at: new Date('2026-03-20T00:00:00Z'),
    onboarding_submitted_at: new Date('2026-03-21T00:00:00Z'),
    onboarding_completed_at: new Date('2026-03-22T00:00:00Z'),
    organizations: {
      org_id: ORG_ID,
      org_name: 'Greenwood School, Delhi',
      org_code: 'ORG001',
    },
    users_students_user_idTousers: null,
    student_enrollments: [
      {
        enrollment_id: 'enr-current',
        academic_year_grade_id: 'ayg-1',
        section_id: 'sec-1',
        roll_number: 'R-01',
        enrollment_date: new Date('2026-04-01T00:00:00Z'),
        exit_date: null,
        status: 'active',
        confirmation_status: 'confirmed',
        confirmed_at: new Date('2026-04-01T00:00:00Z'),
        remarks: null,
        sections: { section_id: 'sec-1', section_name: 'A', room_no: '101' },
        academic_year_grades: {
          academic_years: {
            academic_year_id: 'ay-2026',
            academic_year_name: '2026-2027',
            is_active: true,
          },
          grades: { grade_id: 'g-1', grade_name: 'Grade 1', grade_code: 'G1' },
        },
        student_fee_assignments: [
          { fee_structures: { fee_structure_id: 'fs-1', structure_name: 'Grade 1 Annual' } },
        ],
      },
      {
        enrollment_id: 'enr-prev',
        academic_year_grade_id: 'ayg-0',
        section_id: null,
        roll_number: null,
        enrollment_date: new Date('2025-04-01T00:00:00Z'),
        exit_date: new Date('2026-03-31T00:00:00Z'),
        status: 'promoted',
        confirmation_status: 'confirmed',
        confirmed_at: null,
        remarks: null,
        sections: null,
        academic_year_grades: {
          academic_years: {
            academic_year_id: 'ay-2025',
            academic_year_name: '2025-2026',
            is_active: false,
          },
          grades: { grade_id: 'g-kg', grade_name: 'UKG', grade_code: 'UKG' },
        },
        student_fee_assignments: [],
      },
    ],
    student_parents: [
      {
        parent_id: 'p-1',
        relationship: 'father',
        is_primary_contact: true,
        parents: {
          parent_id: 'p-1',
          first_name: 'Praharsh',
          last_name: 'Madasu',
          phone: '+919999999999',
          email: 'praharsh@example.com',
          occupation: 'Architect',
          users_parents_user_idTousers: null,
        },
      },
      {
        parent_id: 'p-2',
        relationship: 'mother',
        is_primary_contact: false,
        parents: {
          parent_id: 'p-2',
          first_name: 'Anita',
          last_name: 'Madasu',
          phone: '+918888888888',
          email: 'anita@example.com',
          occupation: 'Doctor',
          users_parents_user_idTousers: null,
        },
      },
    ],
    student_address_links: [
      {
        student_address_link_id: 'link-1',
        address_id: ADDR_ID,
        address_type: 'residential',
        is_primary: true,
        addresses: {
          address_id: ADDR_ID,
          address_line_1: '12 MG Road',
          address_line_2: null,
          locality: 'Indiranagar',
          city: 'Delhi',
          district: null,
          state: 'Delhi',
          postal_code: '110001',
          countries: { country_name: 'India', iso_code: 'IN' },
        },
      },
      {
        student_address_link_id: 'link-2',
        address_id: ADDR_ID,
        address_type: 'permanent',
        is_primary: false,
        addresses: {
          address_id: ADDR_ID,
          address_line_1: '12 MG Road',
          address_line_2: null,
          locality: 'Indiranagar',
          city: 'Delhi',
          district: null,
          state: 'Delhi',
          postal_code: '110001',
          countries: { country_name: 'India', iso_code: 'IN' },
        },
      },
    ],
    student_emergency_contacts: [
      {
        emergency_contact_id: 'ec-1',
        contact_name: 'Ramesh Madasu',
        relationship: 'Uncle',
        phone: '+917777777777',
        alternate_phone: null,
        priority: 1,
        pickup_authorized: true,
      },
    ],
    student_consent_responses: [
      {
        consent_response_id: 'cr-1',
        consent_form_id: 'cf-1',
        respondent_parent_id: 'p-1',
        response: 'accepted',
        responded_at: new Date('2026-03-21T10:00:00Z'),
        response_notes: null,
        consent_form_definitions: {
          consent_form_id: 'cf-1',
          form_name: 'Student Code of Conduct',
          form_version: '1.0',
          is_mandatory: true,
        },
        parents: { parent_id: 'p-1', first_name: 'Praharsh', last_name: 'Madasu' },
      },
    ],
    student_documents: [],
    admissions_applications: {
      application_id: APP_ID,
      application_number: 'APP-2026-0001',
      application_date: new Date('2026-03-10T00:00:00Z'),
      status: 'enrolled',
      nationality: 'Indian',
      previous_school_name: 'Little Angels',
      previous_school_address: null,
      previous_school_board: 'CBSE',
      previous_grade: 'UKG',
      previous_school_year: '2025-2026',
      academic_years: { academic_year_id: 'ay-2026', academic_year_name: '2026-2027' },
      leads: null,
      admission_decisions: {
        decision_status: 'approved',
        decision_date: new Date('2026-03-15T00:00:00Z'),
        offer_response_status: 'accepted',
        offer_sent_at: new Date('2026-03-15T12:00:00Z'),
        offer_accepted_at: new Date('2026-03-16T12:00:00Z'),
        scholarship_percentage: 10,
      },
      admission_fee_payments: {
        amount: 1200,
        payment_status: 'paid',
        payment_date: new Date('2026-03-10T11:00:00Z'),
      },
    },
  };
}

async function runTests() {
  console.log('\n===============================================================');
  console.log('  EDULYFE ERP — STUDENT PROFILE AGGREGATION TESTS');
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

  const origFindStudent = prisma.students.findUnique;
  const origFindDues = prisma.student_charge_dues.findMany;
  const origFindTx = prisma.payment_transactions.findMany;
  const origResolveAvatar = UserAvatarService.resolveStudentPhotoUrl;
  const origDocsSummary = StudentDocumentService.getStudentDocumentsSummary;
  const origLedger = StudentLedgerService.getStudentLedgerSummary;

  try {
    await test('Admin receives complete profile with deduplicated addresses, multiple parents, history, and finance', async () => {
      (prisma.students as any).findUnique = async () => buildMockStudentRecord();
      (prisma.student_charge_dues as any).findMany = async () => [];
      (prisma.payment_transactions as any).findMany = async () => [];
      UserAvatarService.resolveStudentPhotoUrl = async () => null;
      StudentDocumentService.getStudentDocumentsSummary = (async () => ({
        student_id: STUDENT_ID,
        application_id: APP_ID,
        completion: { total_required: 4, verified_required: 4 },
        documents: [],
      })) as any;
      StudentLedgerService.getStudentLedgerSummary = (async () => ({
        student: { enrollment: { fee_structure_name: 'Grade 1 Annual' } },
        summary: { net_payable_amount: 27000, total_paid_amount: 6750, outstanding_balance: 20250 },
      })) as any;

      const profile = await StudentProfileAggregateService.getCompleteProfile(STUDENT_ID, {
        roles: ['ADMIN'],
      });

      assert.strictEqual(profile.permanent_student_id, 'ORG001_2027_000582');
      assert.strictEqual(profile.current_academic?.roll_number, 'R-01');
      assert.strictEqual(profile.academic_history.length, 1);
      assert.strictEqual(profile.parents.length, 2);
      assert.strictEqual(profile.addresses.length, 1);
      assert.deepStrictEqual(profile.addresses[0].address_types, ['residential', 'permanent']);
      assert.strictEqual(profile.emergency_contacts.length, 1);
      assert.strictEqual(profile.consents.length, 1);
      assert.strictEqual(profile.permissions.can_view_finance, true);
      assert.strictEqual(profile.finance?.summary?.outstanding_balance, 20250);
    });

    await test('Teacher role does not receive Finance data', async () => {
      (prisma.students as any).findUnique = async () => buildMockStudentRecord();
      UserAvatarService.resolveStudentPhotoUrl = async () => null;
      StudentDocumentService.getStudentDocumentsSummary = (async () => null) as any;

      const profile = await StudentProfileAggregateService.getCompleteProfile(STUDENT_ID, {
        roles: ['TEACHER'],
      });

      assert.strictEqual(profile.permissions.can_view_finance, false);
      assert.strictEqual(profile.finance?.authorized, false);
      assert.strictEqual(profile.finance?.summary, null);
    });

    await test('Missing student throws StudentNotFoundError', async () => {
      (prisma.students as any).findUnique = async () => null;
      let caught: any = null;
      try {
        await StudentProfileAggregateService.getCompleteProfile(STUDENT_ID, { roles: ['ADMIN'] });
      } catch (err) {
        caught = err;
      }
      assert.ok(caught instanceof StudentNotFoundError);
    });
  } finally {
    (prisma.students as any).findUnique = origFindStudent;
    (prisma.student_charge_dues as any).findMany = origFindDues;
    (prisma.payment_transactions as any).findMany = origFindTx;
    UserAvatarService.resolveStudentPhotoUrl = origResolveAvatar;
    StudentDocumentService.getStudentDocumentsSummary = origDocsSummary;
    StudentLedgerService.getStudentLedgerSummary = origLedger;
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
