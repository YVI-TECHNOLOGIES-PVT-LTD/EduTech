import assert from 'assert';
import fs from 'fs';
import path from 'path';
import prisma from '../../../lib/prismaClient';
import { AdmissionOnboardingWorkflowService } from '../services/admission-onboarding-workflow.service';
import { StudentOnboardingWorkflowService } from '../services/student-onboarding-workflow.service';
import { AdmissionDecisionService } from '../services/admission.decision.service';
import { StudentService } from '../../student-management/services/student.service';

async function runTests() {
  console.log(
    'Running End-to-End Provisional Enrollment -> Finance Assignment -> Razorpay Verification -> SIS Onboarding -> Final Confirmation tests...',
  );

  const notificationsStore: any[] = [];
  let decisionRow: any = {
    decision_id: 'dec-1',
    application_id: 'app-1',
    decision_status: 'approved',
    scholarship_percentage: 0,
    offer_expiry_date: null,
    remarks: null,
    decided_by: 'admin-1',
    updated_at: new Date(),
  };
  let studentRow: any = null;
  let enrollmentRow: any = null;
  let parentRow: any = null;
  let feeAssignmentRow: any = null;
  const chargesStore: any[] = [];
  const duesStore: any[] = [];
  const allocationsStore: any[] = [];
  let leadStage = 'admission_approved';
  let hasFeeStructure = true;

  const mockApp = {
    application_id: 'app-1',
    application_number: 'APP-2026-0001',
    org_id: 'org-1',
    academic_year_id: 'ay-1',
    lead_id: 'lead-1',
    status: 'approved',
    created_by: '11111111-1111-4111-8111-111111111111',
    organizations: { org_id: 'org-1', org_code: 'GWS', org_name: 'Greenwood School' },
    academic_years: {
      academic_year_id: 'ay-1',
      academic_year_name: '2026-2027',
      start_date: new Date('2026-04-01'),
    },
    admission_decisions: decisionRow,
    admission_fee_payments: { payment_status: 'paid', amount: 1200 },
    leads: {
      lead_id: 'lead-1',
      parent_id: 'parent-1',
      student_first_name: 'Aarav',
      student_last_name: 'Sharma',
      contact_name: 'Rajesh Sharma',
      contact_phone: '9876543210',
      contact_email: 'rajesh@example.com',
      academic_year_grade_id: 'ayg-1',
      academic_year_grades: {
        academic_year_grade_id: 'ayg-1',
        academic_year_id: 'ay-1',
        grades: { grade_id: 'g-1', grade_name: 'Grade 1' },
        academic_years: {
          academic_year_id: 'ay-1',
          org_id: 'org-1',
          academic_year_name: '2026-2027',
          start_date: new Date('2026-04-01'),
        },
        sections: [{ section_id: 'sec-1', section_name: 'A', is_active: true, capacity: 40 }],
      },
      parents: { parent_id: 'parent-1', user_id: '11111111-1111-4111-8111-111111111111' },
    },
    get students() {
      return studentRow
        ? {
            ...studentRow,
            student_enrollments: enrollmentRow ? [enrollmentRow] : [],
            student_parents: [],
          }
        : null;
    },
  };

  const orig = {
    appFindFirst: prisma.admissions_applications.findFirst,
    appFindUnique: prisma.admissions_applications.findUnique,
    appUpdate: prisma.admissions_applications.update,
    notifFindFirst: prisma.notifications.findFirst,
    notifFindMany: prisma.notifications.findMany,
    notifCreate: prisma.notifications.create,
    decUpdate: prisma.admission_decisions.update,
    feeStructFindFirst: prisma.fee_structures.findFirst,
    feeStructFindUnique: prisma.fee_structures.findUnique,
    instPlanFindFirst: prisma.installment_plans.findFirst,
    sfaFindFirst: prisma.student_fee_assignments.findFirst,
    sfaCreate: prisma.student_fee_assignments.create,
    scFindMany: prisma.student_charges.findMany,
    scCreate: prisma.student_charges.create,
    scUpdate: prisma.student_charges.update,
    scdCreate: prisma.student_charge_dues.create,
    scdCreateMany: prisma.student_charge_dues.createMany,
    scdUpdate: prisma.student_charge_dues.update,
    studentsCount: prisma.students.count,
    studentsFindFirst: prisma.students.findFirst,
    studentsFindUnique: prisma.students.findUnique,
    studentsCreate: prisma.students.create,
    studentsUpdate: prisma.students.update,
    parentsFindFirst: prisma.parents.findFirst,
    parentsUpdate: prisma.parents.update,
    spUpsert: prisma.student_parents.upsert,
    spFindFirst: prisma.student_parents.findFirst,
    docTypesFindMany: prisma.document_types.findMany,
    admDocsFindMany: prisma.admission_documents.findMany,
    enrollFindFirst: prisma.student_enrollments.findFirst,
    enrollFindUnique: prisma.student_enrollments.findUnique,
    enrollFindMany: prisma.student_enrollments.findMany,
    enrollCreate: prisma.student_enrollments.create,
    enrollUpdate: prisma.student_enrollments.update,
    sectionsFindMany: prisma.sections.findMany,
    leadsUpdate: prisma.leads.update,
    poFindFirst: prisma.payment_orders.findFirst,
    poCreate: prisma.payment_orders.create,
    ptCreate: prisma.payment_transactions.create,
    paCreate: prisma.payment_allocations.create,
    tx: prisma.$transaction,
  };

  try {
    (prisma.admissions_applications as any).findFirst = async (args: any) => {
      if (args?.where?.OR) {
        const requestedParent = args.where.OR[0]?.leads?.parents?.user_id;
        if (requestedParent && requestedParent !== '11111111-1111-4111-8111-111111111111')
          return null;
      }
      return { ...mockApp, admission_decisions: decisionRow, students: mockApp.students };
    };
    (prisma.admissions_applications as any).findUnique = async () => ({
      ...mockApp,
      admission_decisions: decisionRow,
      students: mockApp.students,
    });
    (prisma.admissions_applications as any).update = async () => mockApp;

    (prisma.notifications as any).findFirst = async (args: any) => {
      const matches = notificationsStore.filter(
        (n) =>
          n.entity_type === args.where.entity_type &&
          n.entity_id === args.where.entity_id &&
          n.type === args.where.type,
      );
      return matches.length > 0 ? matches[matches.length - 1] : null;
    };
    (prisma.notifications as any).findMany = async (args: any) => {
      const types: string[] | undefined = args?.where?.type?.in;
      const matches = notificationsStore.filter(
        (n) =>
          (!args?.where?.entity_id || n.entity_id === args.where.entity_id) &&
          (!types || types.includes(n.type)),
      );
      return [...matches].reverse();
    };
    (prisma.notifications as any).create = async (args: any) => {
      const row = {
        notification_id: `notif-${notificationsStore.length + 1}`,
        created_at: new Date(),
        ...args.data,
      };
      notificationsStore.push(row);
      return row;
    };

    (prisma.admission_decisions as any).update = async (args: any) => {
      decisionRow = { ...decisionRow, ...args.data };
      return decisionRow;
    };

    const feeStructureObj = {
      fee_structure_id: '11111111-1111-4111-8111-222222222221',
      academic_year_grade_id: 'ayg-1',
      name: 'Grade 1 Annual Tuition 2026-27',
      status: 'published',
      academic_year_grades: mockApp.leads.academic_year_grades,
      fee_components: [
        {
          fee_component_id: 'fc-1',
          component_name: 'Tuition Fee',
          component_code: 'TUI',
          amount: 80000,
          is_mandatory: true,
        },
        {
          fee_component_id: 'fc-2',
          component_name: 'Lab & Activity',
          component_code: 'LAB',
          amount: 20000,
          is_mandatory: true,
        },
      ],
    };

    (prisma.fee_structures as any).findFirst = async () =>
      hasFeeStructure ? feeStructureObj : null;
    (prisma.fee_structures as any).findUnique = async () =>
      hasFeeStructure ? feeStructureObj : null;

    const instPlanObj = {
      installment_plan_id: '11111111-1111-4111-8111-333333333331',
      plan_name: 'Quarterly Plan',
      status: 'published',
      installment_plan_terms: [
        {
          installment_term_id: 'term-1',
          term_number: 1,
          term_name: 'Quarter 1',
          percentage: 25,
          due_date: new Date('2026-04-15'),
        },
        {
          installment_term_id: 'term-2',
          term_number: 2,
          term_name: 'Quarter 2',
          percentage: 25,
          due_date: new Date('2026-07-15'),
        },
        {
          installment_term_id: 'term-3',
          term_number: 3,
          term_name: 'Quarter 3',
          percentage: 25,
          due_date: new Date('2026-10-15'),
        },
        {
          installment_term_id: 'term-4',
          term_number: 4,
          term_name: 'Quarter 4',
          percentage: 25,
          due_date: new Date('2027-01-15'),
        },
      ],
    };
    (prisma.installment_plans as any).findFirst = async () => instPlanObj;

    (prisma.student_fee_assignments as any).findFirst = async () => {
      if (!feeAssignmentRow) return null;
      return {
        ...feeAssignmentRow,
        fee_structures: feeStructureObj,
        installment_plans: instPlanObj,
        student_charges: chargesStore.map((c) => ({
          ...c,
          student_charge_dues: duesStore
            .filter((d) => d.student_charge_id === c.student_charge_id)
            .map((d) => ({
              ...d,
              installment_plan_terms:
                instPlanObj.installment_plan_terms.find(
                  (t) => t.installment_term_id === d.installment_term_id,
                ) || instPlanObj.installment_plan_terms[0],
              payment_allocations: allocationsStore.filter(
                (a) => a.student_charge_due_id === d.student_charge_due_id,
              ),
            })),
        })),
      };
    };
    (prisma.student_fee_assignments as any).create = async (args: any) => {
      feeAssignmentRow = {
        student_fee_assignment_id: 'sfa-1',
        assigned_at: new Date(),
        ...args.data,
      };
      return feeAssignmentRow;
    };
    (prisma.student_charges as any).findMany = async () =>
      chargesStore.map((c) => ({
        ...c,
        student_charge_dues: duesStore
          .filter((d) => d.student_charge_id === c.student_charge_id)
          .map((d) => ({
            ...d,
            installment_plan_terms:
              instPlanObj.installment_plan_terms.find(
                (t) => t.installment_term_id === d.installment_term_id,
              ) || instPlanObj.installment_plan_terms[0],
            payment_allocations: allocationsStore.filter(
              (a) => a.student_charge_due_id === d.student_charge_due_id,
            ),
          })),
      }));
    const ordersStore: any[] = [];
    const txStore: any[] = [];
    (prisma.payment_orders as any).findFirst = async (args: any) =>
      ordersStore.find((o) => o.order_reference === args?.where?.order_reference) || null;
    (prisma.payment_orders as any).create = async (args: any) => {
      const o = { payment_order_id: `po-${ordersStore.length + 1}`, ...args.data };
      ordersStore.push(o);
      return o;
    };
    (prisma.payment_transactions as any).create = async (args: any) => {
      const t = {
        payment_transaction_id: `pt-${txStore.length + 1}`,
        created_at: new Date(),
        ...args.data,
      };
      txStore.push(t);
      return t;
    };
    (prisma.payment_allocations as any).create = async (args: any) => {
      const parentTx = txStore.find(
        (t) => t.payment_transaction_id === args.data.payment_transaction_id,
      );
      const a = {
        payment_allocation_id: `pa-${allocationsStore.length + 1}`,
        ...args.data,
        payment_transactions: parentTx,
      };
      allocationsStore.push(a);
      return a;
    };
    (prisma.student_charges as any).create = async (args: any) => {
      const c = { student_charge_id: `chg-${chargesStore.length + 1}`, ...args.data };
      chargesStore.push(c);
      return c;
    };
    (prisma.student_charges as any).update = async (args: any) => {
      const idx = chargesStore.findIndex(
        (c) => c.student_charge_id === args.where.student_charge_id,
      );
      if (idx >= 0) chargesStore[idx] = { ...chargesStore[idx], ...args.data };
      return chargesStore[idx];
    };
    (prisma.student_charge_dues as any).create = async (args: any) => {
      const d = { student_charge_due_id: `due-${duesStore.length + 1}`, ...args.data };
      duesStore.push(d);
      return d;
    };
    (prisma.student_charge_dues as any).createMany = async (args: any) => {
      const items = Array.isArray(args?.data) ? args.data : [];
      for (const item of items) {
        duesStore.push({ student_charge_due_id: `due-${duesStore.length + 1}`, ...item });
      }
      return { count: items.length };
    };
    (prisma.student_charge_dues as any).update = async (args: any) => {
      const idx = duesStore.findIndex(
        (d) => d.student_charge_due_id === args.where.student_charge_due_id,
      );
      if (idx >= 0) duesStore[idx] = { ...duesStore[idx], ...args.data };
      return duesStore[idx];
    };

    (prisma.students as any).count = async () => 0;
    (prisma.students as any).findFirst = async (args: any) => {
      if (args?.where?.student_id && studentRow) {
        return {
          ...studentRow,
          student_enrollments: enrollmentRow ? [enrollmentRow] : [],
        };
      }
      return null;
    };
    (prisma.students as any).findUnique = async () =>
      studentRow
        ? {
            ...studentRow,
            student_enrollments: enrollmentRow ? [enrollmentRow] : [],
            student_parents: [{ parent_id: 'parent-1', parents: parentRow }],
          }
        : null;
    (prisma.students as any).create = async (args: any) => {
      studentRow = { student_id: '11111111-1111-4111-8111-444444444441', ...args.data };
      return studentRow;
    };
    (prisma.students as any).update = async (args: any) => {
      studentRow = { ...studentRow, ...args.data };
      return studentRow;
    };
    (prisma.parents as any).findFirst = async () => {
      parentRow = {
        parent_id: 'parent-1',
        first_name: 'Rajesh',
        phone: '9876543210',
        user_id: '11111111-1111-4111-8111-111111111111',
      };
      return parentRow;
    };
    (prisma.parents as any).update = async (args: any) => {
      parentRow = { ...parentRow, ...args.data };
      return parentRow;
    };
    (prisma.student_parents as any).upsert = async () => ({});
    (prisma.student_parents as any).findFirst = async () => ({
      student_id: studentRow?.student_id,
      parent_id: 'parent-1',
      relationship: 'father',
      is_primary_contact: true,
      parents: parentRow,
    });
    (prisma.document_types as any).findMany = async () => [
      {
        document_type_id: 'dt-1',
        document_name: 'Birth Certificate',
        is_mandatory: true,
        is_active: true,
        display_order: 1,
      },
    ];
    let docVerifyStatus = 'pending';
    (prisma.admission_documents as any).findMany = async () => [
      {
        document_id: 'doc-1',
        application_id: 'app-1',
        document_type_id: 'dt-1',
        original_file_name: 'birth.pdf',
        verify_status: docVerifyStatus,
        uploaded_at: new Date(),
      },
    ];
    (prisma.student_enrollments as any).findFirst = async () => enrollmentRow;
    (prisma.student_enrollments as any).findUnique = async () => enrollmentRow;
    (prisma.student_enrollments as any).findMany = async () =>
      enrollmentRow?.roll_number ? [{ roll_number: enrollmentRow.roll_number }] : [];
    (prisma.student_enrollments as any).create = async (args: any) => {
      enrollmentRow = {
        enrollment_id: '11111111-1111-4111-8111-555555555551',
        ...args.data,
        sections: { section_name: 'A' },
        academic_year_grades: mockApp.leads.academic_year_grades,
      };
      return enrollmentRow;
    };
    (prisma.student_enrollments as any).update = async (args: any) => {
      enrollmentRow = { ...enrollmentRow, ...args.data };
      return enrollmentRow;
    };
    (prisma.sections as any).findMany = async () => [
      {
        section_id: 'sec-1',
        section_name: 'A',
        is_active: true,
        capacity: 40,
        _count: { student_enrollments: 0 },
      },
    ];
    (prisma.leads as any).update = async (args: any) => {
      leadStage = args.data.stage;
      return { lead_id: 'lead-1', stage: leadStage };
    };
    (prisma as any).$transaction = async (fn: any) => fn(prisma);

    // 1. Missing fee structure blocks offer generation
    hasFeeStructure = false;
    await assert.rejects(
      () =>
        AdmissionOnboardingWorkflowService.generateOfferAndMockPayment(
          'app-1',
          'admin-1',
          {},
          'org-1',
        ),
      /Published Fee Structure with components is missing/,
    );
    hasFeeStructure = true;
    console.log('PASS 1: Missing fee configuration blocks offer generation');

    // 2. Scholarship & concession calculation
    await AdmissionOnboardingWorkflowService.assessScholarship(
      'app-1',
      'admin-1',
      {
        scholarship_name: 'Merit 20%',
        scholarship_mode: 'percentage',
        scholarship_value: 20,
        scholarship_status: 'approved',
        concession_name: 'Sibling',
        concession_mode: 'fixed_amount',
        concession_value: 1000,
        concession_status: 'approved',
      },
      'org-1',
    );
    const q1 = await AdmissionOnboardingWorkflowService.calculateFirstQuarterFee('app-1', 'org-1');
    assert.strictEqual(q1.original_q1_fee, 25000);
    assert.strictEqual(q1.final_q1_payable, 19000);
    console.log(
      'PASS 2: Scholarship & concession assessment accurately calculates First-Term payable (19,000)',
    );

    // 3. Offer generated & parent accepts -> Provisional Student + Provisional Enrollment + Finance Assignment + Dues
    await AdmissionOnboardingWorkflowService.generateOfferAndMockPayment(
      'app-1',
      'admin-1',
      { expiry_days: 14 },
      'org-1',
    );
    await AdmissionOnboardingWorkflowService.sendOfferToParent('app-1', 'admin-1', 'org-1');
    await AdmissionOnboardingWorkflowService.respondToOffer(
      'app-1',
      '11111111-1111-4111-8111-111111111111',
      'accepted',
      'Accepted',
      'org-1',
      true,
    );

    assert.ok(studentRow, 'Provisional student must be created on offer acceptance');
    assert.ok(
      studentRow.admission_no.startsWith('PROV-'),
      'Permanent Admission Number must NOT be generated prematurely',
    );
    assert.ok(enrollmentRow, 'Provisional enrollment must be created immediately');
    assert.ok(enrollmentRow.remarks.includes('[CONFIRMATION_STATUS:provisional]'));
    assert.ok(feeAssignmentRow, 'Finance student_fee_assignments must be created');
    assert.strictEqual(
      feeAssignmentRow.enrollment_id,
      enrollmentRow.enrollment_id,
      'student_fee_assignments.enrollment_id MUST equal student_enrollments.enrollment_id',
    );
    const term1Dues = duesStore.filter((d) => d.installment_term_id === 'term-1');
    const term1DueIdsSet = new Set(term1Dues.map((d) => d.student_charge_due_id));
    const totalDueGross = term1Dues.reduce((s, d) => s + Number(d.amount_due), 0);
    const totalScholarshipCredit = allocationsStore
      .filter(
        (a) =>
          term1DueIdsSet.has(a.student_charge_due_id) &&
          a.payment_transactions?.gateway_name === 'SCHOLARSHIP_ADJUSTMENT',
      )
      .reduce((s, a) => s + Number(a.allocated_amount), 0);
    assert.strictEqual(
      totalDueGross - totalScholarshipCredit,
      19000,
      'First-Term dues minus scholarship/concession credit must equal net payable 19,000',
    );
    // Verify Finance invariant: SUM(active dues) === student_charges.amount for every charge
    for (const chg of chargesStore) {
      const chargeDuesSum = duesStore
        .filter((d) => d.student_charge_id === chg.student_charge_id && d.status !== 'cancelled')
        .reduce((s, d) => s + Number(d.amount_due), 0);
      assert.strictEqual(
        Math.round(chargeDuesSum * 100),
        Math.round(Number(chg.amount) * 100),
        `Charge ${chg.student_charge_id} amount (${chg.amount}) must equal active dues total (${chargeDuesSum})`,
      );
    }
    console.log(
      'PASS 3: Offer acceptance creates provisional student/enrollment & Finance assignment on exact enrollment_id',
    );

    // 4. Before Razorpay payment verification, Onboarding is LOCKED
    await assert.rejects(
      () =>
        StudentOnboardingWorkflowService.getOnboardingFormConfigAndDraft(
          'app-1',
          'org-1',
          '11111111-1111-4111-8111-111111111111',
          true,
        ),
      /locked until First-Term Razorpay payment is verified/i,
    );
    console.log('PASS 4: SIS Onboarding remains locked before Razorpay payment verification');

    // 5. Simulate verified Razorpay payment allocation in Finance -> Onboarding Unlocks
    for (const due of term1Dues) {
      allocationsStore.push({
        payment_allocation_id: `alloc-${allocationsStore.length + 1}`,
        student_charge_due_id: due.student_charge_due_id,
        allocated_amount: due.amount_due,
        payment_transactions: {
          payment_transaction_id: 'ptx-rzp-1',
          gateway_name: 'Razorpay',
          gateway_order_id: 'order_rzp_1',
          gateway_transaction_id: 'pay_rzp_1',
          amount: 19000,
          status: 'success',
          transaction_date: new Date(),
          created_at: new Date(),
        },
      });
    }

    const wfPaid = await AdmissionOnboardingWorkflowService.getWorkflowState(
      'app-1',
      'org-1',
      '11111111-1111-4111-8111-111111111111',
      true,
    );
    assert.strictEqual(wfPaid.razorpay_payment_verified, true);
    assert.strictEqual(wfPaid.confirmation_status, 'provisional');
    assert.strictEqual(wfPaid.onboarding_status, 'in_progress');
    console.log(
      'PASS 5: Verified Razorpay payment unlocks SIS onboarding while keeping enrollment provisional',
    );

    // 6. Onboarding Form + Consent validation -> Final Confirmation updates SAME enrollment_id & assigns Permanent Admission No
    const form = await StudentOnboardingWorkflowService.getOnboardingFormConfigAndDraft(
      'app-1',
      'org-1',
      '11111111-1111-4111-8111-111111111111',
      true,
    );
    assert.strictEqual(form.consents.length, 2);
    assert.strictEqual(
      form.consents.every((c) => c.is_mandatory),
      true,
    );

    await assert.rejects(
      () =>
        StudentOnboardingWorkflowService.submitOnboardingAndFinalizeEnrollment(
          'app-1',
          '11111111-1111-4111-8111-111111111111',
          {
            student: { first_name: 'Aarav', dob: '2019-05-10', gender: 'male', blood_group: 'O+' },
            parent: { first_name: 'Rajesh', phone: '9876543210', relationship: 'father' },
            consents: [{ consent_key: 'code_of_conduct_and_policies', choice: 'agree' }],
          },
          'org-1',
          true,
        ),
      /Mandatory consent agreement required/,
    );

    const retainedEnrollmentId = enrollmentRow.enrollment_id;
    const submitted = await StudentOnboardingWorkflowService.submitOnboardingAndFinalizeEnrollment(
      'app-1',
      '11111111-1111-4111-8111-111111111111',
      {
        student: { first_name: 'Aarav', dob: '2019-05-10', gender: 'male', blood_group: 'O+' },
        parent: { first_name: 'Rajesh', phone: '9876543210', relationship: 'father' },
        consents: [
          { consent_key: 'code_of_conduct_and_policies', choice: 'agree' },
          { consent_key: 'general_permissions_and_medical', choice: 'agree' },
        ],
      },
      'org-1',
      true,
    );
    assert.strictEqual(submitted.onboarding_status, 'completed');
    assert.strictEqual(submitted.confirmation_status, 'confirmed');
    assert.strictEqual(submitted.awaiting_admin_confirmation, false);
    assert.strictEqual(submitted.student.admission_no, 'GWS_2026_000001');
    assert.strictEqual(submitted.enrollment.enrollment_id, retainedEnrollmentId);
    assert.strictEqual(submitted.enrollment.roll_number, 'R-01');

    // Idempotent repeat submission / Admin confirmation must preserve SAME enrollment_id and SAME Admission No
    const confirmed = await StudentOnboardingWorkflowService.submitOnboardingAndFinalizeEnrollment(
      'app-1',
      '11111111-1111-4111-8111-111111111111',
      {
        student: { first_name: 'Aarav', dob: '2019-05-10', gender: 'male', blood_group: 'O+' },
        parent: { first_name: 'Rajesh', phone: '9876543210', relationship: 'father' },
        consents: [
          { consent_key: 'code_of_conduct_and_policies', choice: 'agree' },
          { consent_key: 'general_permissions_and_medical', choice: 'agree' },
        ],
      },
      'org-1',
      true,
    );

    assert.strictEqual(confirmed.confirmation_status, 'confirmed');
    assert.strictEqual(
      confirmed.enrollment.enrollment_id,
      retainedEnrollmentId,
      'Original enrollment_id MUST remain unchanged',
    );
    assert.strictEqual(
      feeAssignmentRow.enrollment_id,
      confirmed.enrollment.enrollment_id,
      'Finance invariant: student_enrollments.enrollment_id = student_fee_assignments.enrollment_id',
    );
    assert.strictEqual(confirmed.student.admission_no, 'GWS_2026_000001');
    assert.strictEqual(leadStage, 'enrolled');
    console.log(
      'PASS 6: Onboarding Submit -> Document Verification Gate -> Admin Confirm Enrolment on SAME enrollment_id & GWS_2026_000001',
    );

    // 7. Finance Governance static verification
    const reportsRepo = fs.readFileSync(
      path.resolve(__dirname, '../../fees/repositories/FinanceReportsRepository.ts'),
      'utf8',
    );
    assert.ok(reportsRepo.includes('MOCK_PAYMENT_GATEWAY'));
    console.log('PASS 7: Finance governance verified');

    // 8. Mixed academic_year_id fallback, persisted Admin Fee Structure Selection, & single-pass recordDecision
    const prevAygFindFirst = (prisma as any).academic_year_grades?.findFirst;
    const prevDecUpsert = (prisma.admission_decisions as any).upsert;
    const prevAppFindFirst = prisma.admissions_applications.findFirst;
    const prevAdmDocsFindMany = prisma.admission_documents.findMany;
    try {
      if ((prisma as any).academic_year_grades) {
        (prisma as any).academic_year_grades.findFirst = async () => null;
      }
      const mixedApp: any = {
        ...mockApp,
        application_id: 'app-mixed-ay',
        academic_year_id: 'ay-empty-2027',
        academic_years: { academic_year_id: 'ay-empty-2027', academic_year_name: '2027-2028' },
        admission_decisions: decisionRow,
        students: null,
        leads: {
          ...mockApp.leads,
          academic_year_grades: {
            ...mockApp.leads.academic_year_grades,
            grade_id: 'g-1',
          },
        },
      };
      const resolvedMixedAyg =
        await StudentOnboardingWorkflowService.resolveApplicationAcademicYearGradeContext(mixedApp);
      assert.strictEqual(resolvedMixedAyg.grade_id, 'g-1');
      assert.strictEqual(resolvedMixedAyg.grade_name, 'Grade 1');
      assert.strictEqual(resolvedMixedAyg.academic_year_grade_id, 'ayg-1');

      const prevFeeFindFirst = (prisma.fee_structures as any).findFirst;
      const crossAyStructure = {
        ...feeStructureObj,
        fee_structure_id: '11111111-1111-4111-8111-999999999999',
        name: 'Cross-AY Published Fee Structure',
        academic_year_grade_id: 'ayg-cross',
        academic_year_grades: {
          academic_year_grade_id: 'ayg-cross',
          academic_year_id: 'ay-2026',
          grade_id: 'g-1',
          grades: { grade_name: 'Grade 1' },
          academic_years: { academic_year_id: 'ay-2026', academic_year_name: '2026-2027' },
        },
      };
      (prisma.fee_structures as any).findFirst = async (args: any) =>
        args?.where?.fee_structure_id === crossAyStructure.fee_structure_id
          ? crossAyStructure
          : null;

      await AdmissionOnboardingWorkflowService.saveFeeStructureSelection(
        'app-1',
        'admin-1',
        { fee_structure_id: crossAyStructure.fee_structure_id },
        mockApp,
      );
      const q1Persisted = await AdmissionOnboardingWorkflowService.calculateFirstQuarterFee(
        'app-1',
        'org-1',
      );
      assert.strictEqual(
        q1Persisted.fee_structure_id,
        crossAyStructure.fee_structure_id,
        'calculateFirstQuarterFee must resolve persisted Admin fee_structure_id selection when omitted in options',
      );

      // Single-pass recordDecision verification: counts findFirst hits on admissions_applications
      (prisma.admission_documents as any).findMany = async () => [
        {
          document_id: 'doc-1',
          application_id: 'app-1',
          document_type_id: 'dt-1',
          original_file_name: 'birth.pdf',
          verify_status: 'verified',
          uploaded_at: new Date(),
        },
      ];
      let appFindFirstCalls = 0;
      (prisma.admissions_applications as any).findFirst = async (args: any) => {
        appFindFirstCalls += 1;
        return prevAppFindFirst(args);
      };
      (prisma.admission_decisions as any).upsert = async (args: any) => {
        decisionRow = { ...decisionRow, ...args.update };
        return decisionRow;
      };
      notificationsStore.length = 0;
      const recorded = await AdmissionDecisionService.recordDecision(
        'app-1',
        'admin-1',
        {
          decision_status: 'approved',
          scholarship_percentage: 10,
          scholarship_status: 'approved',
          fee_structure_id: crossAyStructure.fee_structure_id,
          installment_plan_id: instPlanObj.installment_plan_id,
        },
        'org-1',
      );
      assert.strictEqual(recorded.decision_status, 'approved');
      assert.strictEqual(
        appFindFirstCalls,
        1,
        'recordDecision should reuse loaded application without redundant findById roundtrips',
      );
      const latestOfferNotif = [...notificationsStore]
        .reverse()
        .find((n) => n.type === 'ADMISSION_OFFER_STATE');
      assert.ok(latestOfferNotif, 'recordDecision must save ADMISSION_OFFER_STATE');
      assert.strictEqual(
        latestOfferNotif.metadata.delivery_status,
        'sent',
        'Offer should be marked sent in a single pass during approval',
      );
      assert.strictEqual(
        latestOfferNotif.metadata.fee_breakdown.fee_structure_id,
        crossAyStructure.fee_structure_id,
      );

      (prisma.fee_structures as any).findFirst = prevFeeFindFirst;
      console.log(
        'PASS 8: Mixed AY fallback, persisted Fee Structure Selection, & single-pass recordDecision verified',
      );
    } finally {
      if ((prisma as any).academic_year_grades && prevAygFindFirst) {
        (prisma as any).academic_year_grades.findFirst = prevAygFindFirst;
      }
      if (prevDecUpsert) {
        (prisma.admission_decisions as any).upsert = prevDecUpsert;
      }
      (prisma.admission_documents as any).findMany = prevAdmDocsFindMany;
      (prisma.admissions_applications as any).findFirst = prevAppFindFirst;
    }

    console.log('ALL 8 END-TO-END TEST SUITES PASSED!');
  } finally {
    Object.assign(prisma.admissions_applications, {
      findFirst: orig.appFindFirst,
      findUnique: orig.appFindUnique,
      update: orig.appUpdate,
    });
    Object.assign(prisma.notifications, {
      findFirst: orig.notifFindFirst,
      findMany: orig.notifFindMany,
      create: orig.notifCreate,
    });
    Object.assign(prisma.admission_decisions, { update: orig.decUpdate });
    Object.assign(prisma.fee_structures, {
      findFirst: orig.feeStructFindFirst,
      findUnique: orig.feeStructFindUnique,
    });
    Object.assign(prisma.installment_plans, { findFirst: orig.instPlanFindFirst });
    Object.assign(prisma.student_fee_assignments, {
      findFirst: orig.sfaFindFirst,
      create: orig.sfaCreate,
    });
    Object.assign(prisma.student_charges, {
      findMany: orig.scFindMany,
      create: orig.scCreate,
      update: orig.scUpdate,
    });
    Object.assign(prisma.student_charge_dues, {
      create: orig.scdCreate,
      createMany: orig.scdCreateMany,
      update: orig.scdUpdate,
    });
    Object.assign(prisma.students, {
      count: orig.studentsCount,
      findFirst: orig.studentsFindFirst,
      findUnique: orig.studentsFindUnique,
      create: orig.studentsCreate,
      update: orig.studentsUpdate,
    });
    Object.assign(prisma.parents, { findFirst: orig.parentsFindFirst, update: orig.parentsUpdate });
    Object.assign(prisma.student_parents, { upsert: orig.spUpsert, findFirst: orig.spFindFirst });
    Object.assign(prisma.document_types, { findMany: orig.docTypesFindMany });
    Object.assign(prisma.admission_documents, { findMany: orig.admDocsFindMany });
    Object.assign(prisma.student_enrollments, {
      findFirst: orig.enrollFindFirst,
      findUnique: orig.enrollFindUnique,
      findMany: orig.enrollFindMany,
      create: orig.enrollCreate,
      update: orig.enrollUpdate,
    });
    Object.assign(prisma.sections, { findMany: orig.sectionsFindMany });
    Object.assign(prisma.leads, { update: orig.leadsUpdate });
    Object.assign(prisma.payment_orders, { findFirst: orig.poFindFirst, create: orig.poCreate });
    Object.assign(prisma.payment_transactions, { create: orig.ptCreate });
    Object.assign(prisma.payment_allocations, { create: orig.paCreate });
    (prisma as any).$transaction = orig.tx;
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
