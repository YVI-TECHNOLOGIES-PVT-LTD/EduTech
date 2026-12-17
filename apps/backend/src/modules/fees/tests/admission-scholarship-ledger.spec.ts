import assert from 'assert';
import prisma from '../../../lib/prismaClient';
import { AdmissionScholarshipSyncService } from '../services/AdmissionScholarshipSyncService';
import { StudentLedgerService } from '../services/StudentLedgerService';

async function runTests() {
  console.log('--- Running Admission Scholarship -> Finance Ledger Spec ---');

  const orgId = '11111111-1111-4111-8111-111111111111';
  const studentId = '22222222-2222-4222-8222-222222222222';
  const ayId = '33333333-3333-4333-8333-333333333333';
  const actorId = '44444444-4444-4444-8444-444444444444';

  const origStudentFindFirst = prisma.students.findFirst;
  const origConcessionFindFirst = prisma.scholarship_concessions.findFirst;
  const origTx = prisma.$transaction;

  try {
    // 1. Test syncForStudent creates concession, posts SCHOLARSHIP_ADJUSTMENT ledger entry (without mutating charges/dues amounts), and prevents duplicate sync
    let createdConcession: any = null;
    let chargeUpdateCalled = false;
    let dueAmountMutated = false;
    let updatedDueStatus: string | null = null;
    let createdAdjOrder: any = null;
    let createdAdjTx: any = null;
    const createdAllocs: any[] = [];

    (prisma.students as any).findFirst = async () => ({
      student_id: studentId,
      org_id: orgId,
      application_id: 'app-1',
      admissions_applications: {
        application_number: 'APP-2026-SCH01',
        academic_year_id: ayId,
        admission_decisions: {
          decision_status: 'approved',
          scholarship_percentage: 50,
          decision_date: new Date('2026-12-01'),
          decided_by: actorId,
        },
      },
      student_enrollments: [
        {
          enrollment_id: 'enr-1',
          academic_year_grades: { academic_year_id: ayId },
        },
      ],
    });

    (prisma.scholarship_concessions as any).findFirst = async () => createdConcession;

    (prisma as any).$transaction = async (fn: any) => {
      const tx = {
        scholarship_concessions: {
          create: async ({ data }: any) => {
            createdConcession = { scholarship_concession_id: 'sc-1', ...data };
            return createdConcession;
          },
          update: async ({ data }: any) => {
            createdConcession = { ...createdConcession, ...data };
            return createdConcession;
          },
        },
        student_charge_dues: {
          findMany: async () => [
            {
              student_charge_due_id: 'due-1',
              student_charge_id: 'chg-1',
              amount_due: 50000,
              status: 'pending',
              student_charges: { student_charge_id: 'chg-1', amount: 50000, status: 'active' },
              payment_allocations: [],
            },
          ],
          update: async ({ data }: any) => {
            if (data.amount_due !== undefined) dueAmountMutated = true;
            updatedDueStatus = data.status;
            return {};
          },
        },
        student_charges: {
          update: async () => {
            chargeUpdateCalled = true;
            throw new Error('student_charges.update must not be called');
          },
        },
        payment_orders: {
          findFirst: async () => createdAdjOrder,
          create: async ({ data }: any) => {
            createdAdjOrder = { payment_order_id: 'po-sch-1', ...data };
            return createdAdjOrder;
          },
        },
        payment_transactions: {
          create: async ({ data }: any) => {
            createdAdjTx = { payment_transaction_id: 'pt-sch-1', ...data };
            return createdAdjTx;
          },
        },
        payment_allocations: {
          create: async ({ data }: any) => {
            createdAllocs.push(data);
            return data;
          },
        },
        scholarship_concession_approval_history: {
          create: async () => ({}),
        },
      };
      return fn(tx);
    };

    const sync1 = await AdmissionScholarshipSyncService.syncForStudent(
      orgId,
      studentId,
      actorId,
      ayId,
    );
    assert.strictEqual(sync1.synced, true);
    assert.strictEqual(sync1.percentage, 50);
    assert.strictEqual(sync1.discount_applied_amount, 25000);
    assert.strictEqual(chargeUpdateCalled, false);
    assert.strictEqual(dueAmountMutated, false);
    assert.strictEqual(updatedDueStatus, 'partially_paid');
    assert.strictEqual(createdAdjOrder?.amount, 25000);
    assert.strictEqual(createdAdjTx?.gateway_name, 'SCHOLARSHIP_ADJUSTMENT');
    assert.strictEqual(createdAllocs.length, 1);
    assert.strictEqual(createdAllocs[0].allocated_amount, 25000);
    console.log(
      '✓ Test 1 passed: 50% admission scholarship synced via SCHOLARSHIP_ADJUSTMENT (-25,000 on 50,000) without mutating charges',
    );

    // 2. Idempotent retry does not duplicate or double-discount
    const sync2 = await AdmissionScholarshipSyncService.syncForStudent(
      orgId,
      studentId,
      actorId,
      ayId,
    );
    assert.strictEqual(sync2.synced, false);
    assert.strictEqual(sync2.already_exists, true);
    assert.strictEqual(sync2.discount_applied_amount, 0);
    console.log('✓ Test 2 passed: Duplicate sync is idempotent and prevents double discount');

    // 3. StudentLedgerService.getStudentLedgerSummary separates SCHOLARSHIP_ADJUSTMENT from paid cash
    const origChargesFindMany = prisma.student_charges.findMany;
    const origOrdersFindMany = prisma.payment_orders.findMany;
    const origConcessionsFindMany = prisma.scholarship_concessions.findMany;
    const origAppFindUnique = prisma.admissions_applications.findUnique;

    try {
      (prisma.students as any).findFirst = async () => ({
        student_id: studentId,
        org_id: orgId,
        application_id: 'app-1',
        admission_no: 'GWS_2026_000001',
        first_name: 'Hari',
        last_name: 'madasu',
        dob: null,
        gender: 'male',
        status: 'active',
        student_enrollments: [
          {
            enrollment_id: 'enr-1',
            roll_number: '1',
            status: 'active',
            section_id: null,
            sections: null,
            academic_year_grades: {
              academic_year_id: ayId,
              academic_years: { academic_year_name: '2026-2027' },
              grade_id: 'g-1',
              grades: { grade_name: 'Grade 1' },
            },
            student_fee_assignments: [
              {
                student_fee_assignment_id: 'sfa-1',
                status: 'active',
                fee_structures: {
                  fee_components: [{ amount: 50000 }],
                },
              },
            ],
          },
        ],
      });

      (prisma.student_charges as any).findMany = async () => [
        {
          student_charge_id: 'chg-1',
          status: 'active',
          amount: 50000,
          student_charge_dues: [
            {
              student_charge_due_id: 'due-1',
              status: 'partially_paid',
              amount_due: 50000,
              due_date: new Date('2027-01-15'),
              payment_allocations: [
                {
                  allocated_amount: 10000,
                  payment_transactions: { status: 'success', gateway_name: 'razorpay' },
                },
                {
                  allocated_amount: 25000,
                  payment_transactions: {
                    status: 'success',
                    gateway_name: 'SCHOLARSHIP_ADJUSTMENT',
                  },
                },
              ],
            },
          ],
        },
      ];
      (prisma.payment_orders as any).findMany = async () => [
        {
          payment_transactions: [
            { status: 'success', amount: 10000, gateway_name: 'razorpay' },
            { status: 'success', amount: 25000, gateway_name: 'SCHOLARSHIP_ADJUSTMENT' },
          ],
        },
      ];
      (prisma.scholarship_concessions as any).findMany = async () => [
        {
          scholarship_concession_id: 'sc-1',
          concession_name: 'Admission Merit Scholarship (APP-2026-SCH01)',
          scholarship_type: 'merit',
          concession_percentage: 50,
          approved_percentage: 50,
          applied_percentage: 50,
          status: 'applied',
          scope: 'academic_year',
          applied_at: new Date(),
        },
      ];
      (prisma.admissions_applications as any).findUnique = async () => null;

      const ledger = await StudentLedgerService.getStudentLedgerSummary(orgId, studentId, ayId);
      assert.strictEqual(ledger.summary.total_original_fee_amount, 50000);
      assert.strictEqual(ledger.summary.scholarship_discount_amount, 25000);
      assert.strictEqual(ledger.summary.net_payable_amount, 25000);
      assert.strictEqual(ledger.summary.total_paid_amount, 10000);
      assert.strictEqual(ledger.summary.outstanding_balance, 15000);
      assert.strictEqual(ledger.summary.concessions_count, 1);
      console.log(
        '✓ Test 3 passed: StudentLedgerSummary calculates Original (50k), Scholarship (-25k), Net (25k), Paid (10k), Outstanding (15k)',
      );
    } finally {
      (prisma.student_charges as any).findMany = origChargesFindMany;
      (prisma.payment_orders as any).findMany = origOrdersFindMany;
      (prisma.scholarship_concessions as any).findMany = origConcessionsFindMany;
      (prisma.admissions_applications as any).findUnique = origAppFindUnique;
    }
  } finally {
    (prisma.students as any).findFirst = origStudentFindFirst;
    (prisma.scholarship_concessions as any).findFirst = origConcessionFindFirst;
    (prisma as any).$transaction = origTx;
  }

  console.log('ALL ADMISSION SCHOLARSHIP LEDGER TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Admission scholarship ledger spec failed:', err);
  process.exit(1);
});
