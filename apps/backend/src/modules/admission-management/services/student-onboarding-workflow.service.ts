import { Prisma, notification_category } from '@prisma/client';
import prisma from '../../../lib/prismaClient';
import { AdmissionRepository } from '../repositories/admission.repository';
import { ApplicationNotFoundError, ApplicationValidationError } from '../errors/admission.errors';
import { AdmissionOnboardingWorkflowService } from './admission-onboarding-workflow.service';
import { StudentLedgerService } from '../../fees/services/StudentLedgerService';
import { AdmissionScholarshipSyncService } from '../../fees/services/AdmissionScholarshipSyncService';
import { RollNumberService } from '../../student-management/services/roll-number.service';
import { logger } from '../../../utils/logger';

export type OnboardingLifecycleStatus = 'locked' | 'in_progress' | 'submitted' | 'completed';
export type EnrollmentConfirmationStatus = 'provisional' | 'confirmed';
export type ConsentChoice = 'agree' | 'do_not_agree' | 'unanswered';

export const VALID_BLOOD_GROUPS = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
  'Unknown',
] as const;

export interface OnboardingConsentDefinitionItem {
  consent_key: string;
  title: string;
  version: string;
  content: string;
  is_mandatory: boolean;
  effective_date: string;
}

export interface OnboardingConsentResponseItem {
  consent_key: string;
  version: string;
  choice: ConsentChoice;
  content_snapshot?: string;
  org_id?: string | null;
  student_id?: string | null;
  responded_at: string | null;
  responded_by: string | null;
  created_at?: string | null;
}

export interface OnboardingDraftPayload {
  student?: {
    first_name?: string;
    last_name?: string | null;
    dob?: string | null;
    gender?: string | null;
    blood_group?: string | null;
    nationality?: string | null;
  };
  parent?: {
    first_name?: string;
    last_name?: string | null;
    phone?: string;
    email?: string | null;
    occupation?: string | null;
    relationship?: string;
  };
  academic_history?: {
    previous_school_name?: string | null;
    previous_school_board?: string | null;
    previous_grade?: string | null;
    previous_school_year?: string | null;
    previous_school_address?: string | null;
  };
  address?: {
    residential_line1?: string | null;
    residential_city?: string | null;
    residential_state?: string | null;
    residential_postal_code?: string | null;
    residential_country?: string | null;
    same_as_permanent?: boolean;
    permanent_line1?: string | null;
    permanent_city?: string | null;
    permanent_state?: string | null;
    permanent_postal_code?: string | null;
    permanent_country?: string | null;
  };
  emergency_contact?: {
    contact_name?: string | null;
    relationship?: string | null;
    phone?: string | null;
    alternate_phone?: string | null;
  };
  consents?: Array<{
    consent_key: string;
    choice: ConsentChoice;
  }>;
}

export interface PersistedOnboardingRecord {
  onboarding_status: OnboardingLifecycleStatus;
  confirmation_status: EnrollmentConfirmationStatus;
  student_id: string | null;
  admission_no: string | null;
  parent_id: string | null;
  enrollment_id: string | null;
  student_fee_assignment_id: string | null;
  first_term_due_ids: string[];
  section_id: string | null;
  section_name: string | null;
  started_at: string | null;
  submitted_at: string | null;
  completed_at: string | null;
  draft: OnboardingDraftPayload;
  consent_responses: OnboardingConsentResponseItem[];
}

const ENTITY_ONBOARDING_FORM = 'admission_onboarding_form';
const TYPE_ONBOARDING_RECORD = 'ADMISSION_ONBOARDING_RECORD';
const TYPE_ONBOARDING_AVAILABLE = 'ADMISSION_ONBOARDING_AVAILABLE';
const TYPE_ENROLLMENT_COMPLETED = 'ADMISSION_ENROLLMENT_COMPLETED';

export const INSTITUTIONAL_CONSENT_DEFINITIONS: OnboardingConsentDefinitionItem[] = [
  {
    consent_key: 'code_of_conduct_and_policies',
    title: 'Student Code of Conduct & General School Policies',
    version: '2026.1',
    content: [
      "By enrolling my child in the institution, I acknowledge and agree to follow the school's general rules, regulations and guidelines.",
      'I understand that:',
      '1. My child is expected to maintain discipline and respectful behaviour within the school premises.',
      '2. My child should follow the instructions provided by teachers and authorized school staff.',
      '3. Regular attendance, punctuality and participation in academic activities are important.',
      '4. The school may communicate academic updates, announcements, attendance information and other relevant information through its official communication channels.',
      '5. I am responsible for providing accurate student and parent information and updating the school whenever any important information changes.',
      '6. I will cooperate with the school administration regarding academic progress, student welfare and institutional activities.',
      "I acknowledge that I have read and understood these general school policies and agree to support my child's participation in the school's educational environment.",
    ].join('\n\n'),
    is_mandatory: true,
    effective_date: '2026-04-01',
  },
  {
    consent_key: 'general_permissions_and_medical',
    title: 'General School Permissions & Emergency Medical Assistance',
    version: '2026.1',
    content: [
      "I authorize the school administration and authorized staff to take reasonable actions necessary for my child's safety and well-being during school hours and institution-organized activities.",
      'I understand and acknowledge that:',
      '1. The school may contact me or the emergency contact provided in the student registration form whenever necessary.',
      '2. In an emergency, the school may arrange appropriate first-aid assistance and contact suitable medical services when required.',
      '3. The school may use the parent and student contact details for official school communication.',
      '4. The school may share relevant student information with authorized school personnel for legitimate academic, administrative and student welfare purposes.',
      '5. I will ensure that the emergency contact details and medical information provided to the school are accurate and updated.',
      '6. I understand that the school will take reasonable steps to safeguard student information and handle it according to applicable policies.',
      'I acknowledge that I have read and understood these permissions and authorize the school to act accordingly.',
    ].join('\n\n'),
    is_mandatory: true,
    effective_date: '2026-04-01',
  },
];

function isValidUuid(val?: string | null): val is string {
  return (
    typeof val === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)
  );
}

function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export class StudentOnboardingWorkflowService {
  static async getLatestRecord(applicationId: string): Promise<PersistedOnboardingRecord | null> {
    const row = await prisma.notifications.findFirst({
      where: {
        entity_type: ENTITY_ONBOARDING_FORM,
        entity_id: applicationId,
        type: TYPE_ONBOARDING_RECORD,
      },
      orderBy: { created_at: 'desc' },
    });
    return (row?.metadata as unknown as PersistedOnboardingRecord) || null;
  }

  private static async saveRecord(params: {
    app: any;
    actorId?: string | null;
    type?: string;
    title: string;
    message: string;
    record: PersistedOnboardingRecord;
    actionUrl?: string;
  }) {
    const candidates = [
      params.app?.leads?.parents?.user_id,
      params.app?.created_by,
      params.app?.leads?.created_by,
      params.actorId,
    ].filter((id) => isValidUuid(id));

    let recipient = candidates[0] as string | undefined;
    if (!recipient) {
      const fallbackUser = await prisma.users.findFirst({
        where: { org_id: params.app.org_id, status: 'active' },
        select: { user_id: true },
        orderBy: { created_at: 'asc' },
      });
      recipient = fallbackUser?.user_id;
    }
    if (!recipient) {
      throw new ApplicationValidationError(
        'No active user found in organization to anchor onboarding record',
      );
    }

    return prisma.notifications.create({
      data: {
        org_id: params.app.org_id,
        recipient_user_id: recipient,
        category: notification_category.ADMISSION,
        type: params.type || TYPE_ONBOARDING_RECORD,
        title: params.title,
        message: params.message,
        entity_type: ENTITY_ONBOARDING_FORM,
        entity_id: params.app.application_id,
        action_url: params.actionUrl || '/app/admissions/fees',
        metadata: params.record as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * STAGE 2 & 3: Create or Retrieve Provisional Student + Provisional Enrollment (confirmation_status = 'provisional')
   * + Assign Published Finance Fee Structure using that EXACT enrollment_id, generating charges & First-Term dues.
   * Does NOT generate permanent Admission Number or confirm enrollment.
   */
  static async createProvisionalStudentAndEnrollment(
    applicationId: string,
    actorId: string | null,
    orgId?: string,
    precomputedQ1Breakdown?: any,
  ) {
    const app = await prisma.admissions_applications.findUnique({
      where: { application_id: applicationId },
      include: {
        admission_decisions: true,
        organizations: true,
        academic_years: true,
        leads: {
          include: {
            parents: true,
            academic_year_grades: {
              include: { grades: true, academic_years: true },
            },
          },
        },
        students: {
          include: {
            student_parents: { include: { parents: true } },
            student_enrollments: {
              include: {
                sections: true,
                academic_year_grades: { include: { grades: true, academic_years: true } },
                student_fee_assignments: { where: { status: 'active' } },
              },
            },
          },
        },
      },
    });

    if (!app) throw new ApplicationNotFoundError(applicationId);
    if (orgId && app.org_id !== orgId) {
      throw new ApplicationNotFoundError(applicationId);
    }
    if (!app.admission_decisions || app.admission_decisions.decision_status !== 'approved') {
      throw new ApplicationValidationError(
        'Application must be approved before creating provisional student & enrollment.',
      );
    }

    const aygId = app.leads?.academic_year_grade_id;
    if (!aygId) {
      throw new ApplicationValidationError(
        'Academic Year and Grade mapping is required before creating provisional enrollment.',
      );
    }

    // Calculate First-Term fee & validate published fee structure exists before provisioning
    const q1Breakdown =
      precomputedQ1Breakdown ||
      (await AdmissionOnboardingWorkflowService.calculateFirstQuarterFee(
        applicationId,
        app.org_id,
      ));

    const lead = app.leads;
    const authorUuid = isValidUuid(actorId) ? actorId : undefined;
    const parentPhone = lead?.contact_phone || '0000000000';
    const parentEmail = lead?.contact_email || undefined;
    const parentName = lead?.contact_name || 'Parent';

    const year = new Date().getFullYear();
    const shortApp = (app.application_number || applicationId.slice(0, 8))
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(-8);
    const provisionalAdmissionNo = `PROV-${year}-${shortApp}`.slice(0, 30);

    const existingStudent: any = app.students;
    const existingEnrollment: any =
      existingStudent?.student_enrollments?.find((e: any) => e.academic_year_grade_id === aygId) ||
      existingStudent?.student_enrollments?.[0];
    const existingParent: any =
      existingStudent?.student_parents?.[0]?.parents || lead?.parents || null;
    const existingFeeAssignment: any = existingEnrollment?.student_fee_assignments?.[0] || null;

    // Fast-path: if provisional student, parent, enrollment, and fee assignment already exist,
    // skip the provisioning transaction and assignFeeStructure re-validation roundtrips.
    const txResult =
      existingStudent && existingEnrollment && existingParent
        ? {
            student: existingStudent,
            parent: existingParent,
            enrollment: existingEnrollment,
          }
        : await prisma.$transaction(
            async (tx) => {
              let parent: any = null;
              if (lead?.parent_id) {
                parent = await tx.parents.findFirst({
                  where: { parent_id: lead.parent_id, org_id: app.org_id },
                });
              }
              if (!parent) {
                const candidateUserIds = Array.from(
                  new Set([app.created_by, authorUuid].filter((v): v is string => isValidUuid(v))),
                );
                if (candidateUserIds.length > 0) {
                  parent = await tx.parents.findFirst({
                    where: { org_id: app.org_id, user_id: { in: candidateUserIds } },
                  });
                }
              }
              if (!parent && parentPhone && parentPhone !== '0000000000') {
                parent = await tx.parents.findFirst({
                  where: { org_id: app.org_id, phone: parentPhone },
                });
              }
              if (!parent && parentEmail) {
                parent = await tx.parents.findFirst({
                  where: {
                    org_id: app.org_id,
                    email: { equals: parentEmail, mode: 'insensitive' },
                  },
                });
              }
              if (!parent) {
                const parts = parentName.trim().split(' ');
                parent = await tx.parents.create({
                  data: {
                    org_id: app.org_id,
                    first_name: parts[0] || 'Parent',
                    last_name: parts.slice(1).join(' ') || undefined,
                    phone: parentPhone,
                    email: parentEmail,
                    user_id: isValidUuid(app.created_by) ? app.created_by : undefined,
                    created_by: authorUuid,
                  },
                });
              } else if (!parent.user_id && isValidUuid(app.created_by)) {
                parent = await tx.parents.update({
                  where: { parent_id: parent.parent_id },
                  data: { user_id: app.created_by },
                });
              }

              let student: any = app.students;
              if (!student) {
                student = await tx.students.create({
                  data: {
                    org_id: app.org_id,
                    application_id: applicationId,
                    admission_no: provisionalAdmissionNo,
                    first_name: lead?.student_first_name || 'Student',
                    last_name: lead?.student_last_name || undefined,
                    dob: lead?.dob ? new Date(lead.dob) : undefined,
                    gender: lead?.gender || undefined,
                    nationality: app.nationality || undefined,
                    admission_date: new Date(),
                    status: 'active',
                    created_by: authorUuid,
                  },
                });
              }

              const relationshipEnum = lead?.contact_relationship || 'guardian';
              await tx.student_parents.upsert({
                where: {
                  student_id_parent_id: {
                    student_id: student.student_id,
                    parent_id: parent.parent_id,
                  },
                },
                update: {
                  relationship: relationshipEnum as any,
                  is_primary_contact: true,
                  updated_at: new Date(),
                },
                create: {
                  student_id: student.student_id,
                  parent_id: parent.parent_id,
                  relationship: relationshipEnum as any,
                  is_primary_contact: true,
                  created_by: authorUuid,
                },
              });

              if (app.lead_id && lead && !lead.parent_id) {
                await tx.leads.update({
                  where: { lead_id: app.lead_id },
                  data: { parent_id: parent.parent_id, updated_at: new Date() },
                });
              }

              // Create or retrieve the SINGLE provisional student_enrollments record
              let enrollment = await tx.student_enrollments.findFirst({
                where: {
                  student_id: student.student_id,
                  academic_year_grade_id: aygId,
                },
                include: { sections: true },
              });

              if (!enrollment) {
                const activeSections = await tx.sections.findMany({
                  where: { academic_year_grade_id: aygId, is_active: true },
                  orderBy: { section_name: 'asc' },
                  include: {
                    _count: { select: { student_enrollments: { where: { status: 'active' } } } },
                  },
                });
                const availableSection =
                  activeSections.find((s) => s._count.student_enrollments < (s.capacity ?? 40)) ||
                  activeSections[0] ||
                  null;

                enrollment = await tx.student_enrollments.create({
                  data: {
                    student_id: student.student_id,
                    academic_year_grade_id: aygId,
                    section_id: availableSection?.section_id || undefined,
                    enrollment_date: new Date(),
                    status: 'active',
                    remarks: `[CONFIRMATION_STATUS:provisional] Provisional enrollment created for ${app.application_number}`,
                    created_by: authorUuid,
                  },
                  include: { sections: true },
                });
              }

              return { student, parent, enrollment };
            },
            { maxWait: 15000, timeout: 30000 },
          );

    // 2. Align provisional enrollment AYG (and its section_id) if fee structure was chosen for another AYG without prior fee assignment
    if (
      !existingFeeAssignment &&
      q1Breakdown.academic_year_grade_id &&
      txResult.enrollment.academic_year_grade_id !== q1Breakdown.academic_year_grade_id &&
      (txResult.enrollment.remarks || '').includes('[CONFIRMATION_STATUS:provisional]')
    ) {
      const targetSections = await prisma.sections.findMany({
        where: { academic_year_grade_id: q1Breakdown.academic_year_grade_id, is_active: true },
        orderBy: { section_name: 'asc' },
        include: {
          _count: { select: { student_enrollments: { where: { status: 'active' } } } },
        },
      });
      const currentSecName = txResult.enrollment.sections?.section_name?.trim().toLowerCase();
      const alignedSection =
        (currentSecName
          ? targetSections.find((s) => s.section_name.trim().toLowerCase() === currentSecName)
          : undefined) ||
        targetSections.find((s) => s._count.student_enrollments < (s.capacity ?? 40)) ||
        targetSections[0] ||
        null;

      txResult.enrollment = await prisma.student_enrollments.update({
        where: { enrollment_id: txResult.enrollment.enrollment_id },
        data: {
          academic_year_grade_id: q1Breakdown.academic_year_grade_id,
          section_id: alignedSection?.section_id || null,
          updated_at: new Date(),
          updated_by: authorUuid || undefined,
        },
        include: { sections: true },
      });
    }

    // 3. Assign Published Finance Fee Structure using the EXACT provisional enrollment_id
    const assignmentResult =
      existingFeeAssignment &&
      existingFeeAssignment.fee_structure_id === q1Breakdown.fee_structure_id
        ? {
            student_fee_assignment_id: existingFeeAssignment.student_fee_assignment_id,
            is_idempotent_replay: true,
          }
        : await StudentLedgerService.assignFeeStructure(app.org_id, authorUuid || null, {
            studentId: txResult.student.student_id,
            feeStructureId: q1Breakdown.fee_structure_id,
            enrollmentId: txResult.enrollment.enrollment_id,
            installmentPlanId: q1Breakdown.installment_plan_id || undefined,
            notes: `Admission Provisional Enrollment (${app.application_number})`,
          });

    const assignmentId = assignmentResult.student_fee_assignment_id;

    // 3a. Sync approved admission scholarship into Finance scholarship_concessions (idempotent)
    if (typeof (prisma as any).scholarship_concessions?.findFirst === 'function') {
      await AdmissionScholarshipSyncService.syncForStudent(
        app.org_id,
        txResult.student.student_id,
        authorUuid,
        q1Breakdown.academic_year_id || app.academic_year_id,
      ).catch((syncErr: any) => {
        logger.warn('[StudentOnboardingWorkflow] Admission scholarship sync notice:', {
          applicationId,
          studentId: txResult.student.student_id,
          error: syncErr?.message,
        });
      });
    }

    // 3. Resolve Term-1 dues & apply approved scholarship/concession reduction if any
    const charges = await prisma.student_charges.findMany({
      where: { student_fee_assignment_id: assignmentId },
      include: {
        student_charge_dues: {
          include: {
            installment_plan_terms: true,
            payment_allocations: { include: { payment_transactions: true } },
          },
          orderBy: [{ due_date: 'asc' }, { created_at: 'asc' }],
        },
      },
    });

    const allDues = charges.flatMap((c) => c.student_charge_dues);
    // Identify First-Term dues (term_number === 1 or earliest due_date)
    const earliestDate =
      allDues.length > 0 ? Math.min(...allDues.map((d) => new Date(d.due_date).getTime())) : null;
    const firstTermDues = allDues.filter(
      (d) =>
        d.installment_plan_terms?.term_number === 1 ||
        (earliestDate !== null && new Date(d.due_date).getTime() === earliestDate),
    );

    // Apply approved scholarship/concession difference on Term-1 dues once (if not already reduced)
    const totalTerm1Gross = roundMoney(
      firstTermDues.reduce((sum, d) => sum + Number(d.amount_due), 0),
    );
    const totalDiscount = roundMoney(
      (q1Breakdown.approved_scholarship_amount || 0) +
        (q1Breakdown.approved_concession_amount || 0),
    );
    const existingScholarshipCredit = roundMoney(
      firstTermDues.reduce((sum: number, d: any) => {
        const creditForDue = (d.payment_allocations || []).reduce((s: number, a: any) => {
          if (
            a?.payment_transactions?.gateway_name === 'SCHOLARSHIP_ADJUSTMENT' &&
            a?.payment_transactions?.status === 'success'
          ) {
            return s + Number(a.allocated_amount || 0);
          }
          return s;
        }, 0);
        return sum + creditForDue;
      }, 0),
    );
    const remainingToCredit = roundMoney(
      Math.max(0, Math.min(totalTerm1Gross, totalDiscount) - existingScholarshipCredit),
    );

    if (
      remainingToCredit > 0.01 &&
      firstTermDues.length > 0 &&
      totalTerm1Gross - existingScholarshipCredit > q1Breakdown.final_q1_payable + 0.01
    ) {
      let toAllocate = remainingToCredit;
      const allocPlan: Array<{ dueId: string; amount: number }> = [];
      for (const due of firstTermDues) {
        if (toAllocate <= 0) break;
        const alreadyAllocated = (due.payment_allocations || []).reduce(
          (s: number, a: any) =>
            a?.payment_transactions?.status === 'success' ? s + Number(a.allocated_amount || 0) : s,
          0,
        );
        const remDue = Math.max(0, roundMoney(Number(due.amount_due) - alreadyAllocated));
        const allocAmt = Math.min(remDue, toAllocate);
        if (allocAmt > 0) {
          allocPlan.push({
            dueId: due.student_charge_due_id,
            amount: roundMoney(allocAmt),
          });
          toAllocate = roundMoney(toAllocate - allocAmt);
        }
      }

      if (allocPlan.length > 0 && typeof (prisma as any).payment_orders?.create === 'function') {
        const creditTotal = roundMoney(allocPlan.reduce((s, p) => s + p.amount, 0));
        const adjOrderRef = `SCH-ADJ-${applicationId
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 12)
          .toUpperCase()}-${Math.round(creditTotal * 100)}`;

        await prisma.$transaction(
          async (tx) => {
            const existingOrder = await tx.payment_orders.findFirst({
              where: { order_reference: adjOrderRef },
            });
            if (existingOrder) return;

            const adjOrder = await tx.payment_orders.create({
              data: {
                student_id: txResult.student.student_id,
                student_charge_due_id: allocPlan[0].dueId,
                amount: creditTotal,
                currency_code: 'INR',
                status: 'paid',
                order_reference: adjOrderRef,
                description: `Approved Admission Scholarship / Concession Credit (${app.application_number})`,
                created_by: authorUuid,
                updated_by: authorUuid,
              },
            });

            const adjTx = await tx.payment_transactions.create({
              data: {
                payment_order_id: adjOrder.payment_order_id,
                payment_method: 'other',
                status: 'success',
                gateway_name: 'SCHOLARSHIP_ADJUSTMENT',
                gateway_order_id: adjOrderRef,
                gateway_transaction_id: adjOrderRef,
                amount: creditTotal,
                currency_code: 'INR',
                transaction_date: new Date(),
                gateway_response: {
                  type: 'scholarship_concession_credit',
                  application_id: applicationId,
                  approved_scholarship_amount: q1Breakdown.approved_scholarship_amount || 0,
                  approved_concession_amount: q1Breakdown.approved_concession_amount || 0,
                },
                created_by: authorUuid,
                updated_by: authorUuid,
              },
            });

            for (const item of allocPlan) {
              await tx.payment_allocations.create({
                data: {
                  payment_transaction_id: adjTx.payment_transaction_id,
                  student_charge_due_id: item.dueId,
                  allocated_amount: item.amount,
                  created_by: authorUuid,
                  updated_by: authorUuid,
                },
              });
              const targetDue = firstTermDues.find((d) => d.student_charge_due_id === item.dueId);
              if (targetDue && typeof tx.student_charge_dues?.update === 'function') {
                const priorSuccess = (targetDue.payment_allocations || []).reduce(
                  (s: number, a: any) =>
                    a?.payment_transactions?.status === 'success'
                      ? s + Number(a.allocated_amount || 0)
                      : s,
                  0,
                );
                const newAllocated = roundMoney(priorSuccess + item.amount);
                const dueTotal = Number(targetDue.amount_due || 0);
                await tx.student_charge_dues.update({
                  where: { student_charge_due_id: item.dueId },
                  data: {
                    status: newAllocated + 0.001 >= dueTotal ? 'paid' : 'partially_paid',
                    updated_at: new Date(),
                    updated_by: authorUuid,
                  },
                });
              }
            }
          },
          { maxWait: 15000, timeout: 30000 },
        );
      }
    }

    const firstTermDueIds = firstTermDues.map((d) => d.student_charge_due_id);
    const existingRecord = await this.getLatestRecord(applicationId);
    const isConfirmed =
      existingRecord?.confirmation_status === 'confirmed' ||
      (txResult.enrollment.remarks || '').includes('[CONFIRMATION_STATUS:confirmed]');

    const record: PersistedOnboardingRecord = {
      onboarding_status: isConfirmed ? 'completed' : existingRecord?.onboarding_status || 'locked',
      confirmation_status: isConfirmed ? 'confirmed' : 'provisional',
      student_id: txResult.student.student_id,
      admission_no: txResult.student.admission_no,
      parent_id: txResult.parent.parent_id,
      enrollment_id: txResult.enrollment.enrollment_id,
      student_fee_assignment_id: assignmentId,
      first_term_due_ids: firstTermDueIds,
      section_id: txResult.enrollment.section_id || null,
      section_name: txResult.enrollment.sections?.section_name || null,
      started_at: existingRecord?.started_at || null,
      submitted_at: existingRecord?.submitted_at || null,
      completed_at: existingRecord?.completed_at || null,
      draft: existingRecord?.draft || {},
      consent_responses: existingRecord?.consent_responses || [],
    };

    await this.saveRecord({
      app,
      actorId,
      type: TYPE_ONBOARDING_RECORD,
      title: `Provisional Enrollment & Finance Mapped (${txResult.enrollment.enrollment_id.slice(0, 8)})`,
      message: `Provisional enrollment created and Finance fee structure assigned (${assignmentId.slice(0, 8)}). Proceed to Razorpay payment.`,
      record,
    });

    logger.info('Provisional student, enrollment, and Finance fee assignment ready', {
      applicationId,
      studentId: txResult.student.student_id,
      enrollmentId: txResult.enrollment.enrollment_id,
      assignmentId,
      firstTermDueIds,
    });

    return {
      success: true,
      student: txResult.student,
      parent: txResult.parent,
      enrollment: txResult.enrollment,
      confirmation_status: record.confirmation_status,
      enrollment_id: txResult.enrollment.enrollment_id,
      student_fee_assignment_id: assignmentId,
      assigned_fee_structure_id: q1Breakdown.fee_structure_id,
      charges_count: charges.length,
      dues_count: allDues.length,
      is_idempotent_replay: Boolean((assignmentResult as any).is_idempotent_replay),
      first_term_due_ids: firstTermDueIds,
    };
  }

  /**
   * Authoritative Finance & Razorpay Payment Verification Check on First-Term Dues.
   */
  static async getProvisionalFinanceAndPaymentStatus(
    studentId: string,
    enrollmentId: string | null,
    firstTermDueIds: string[],
  ) {
    if (!studentId || !enrollmentId) {
      return {
        fee_assigned: false,
        student_fee_assignment_id: null,
        first_term_due_ids: [],
        total_due_amount: 0,
        scholarship_credit_amount: 0,
        total_paid_amount: 0,
        remaining_payable_amount: 0,
        razorpay_payment_verified: false,
        latest_transaction: null,
      };
    }

    const assignment = await prisma.student_fee_assignments.findFirst({
      where: { enrollment_id: enrollmentId, status: 'active' },
      include: {
        student_charges: {
          include: {
            student_charge_dues: {
              include: {
                installment_plan_terms: true,
                payment_allocations: {
                  include: {
                    payment_transactions: true,
                  },
                },
              },
              orderBy: [{ due_date: 'asc' }],
            },
          },
        },
      },
    });

    if (!assignment) {
      return {
        fee_assigned: false,
        student_fee_assignment_id: null,
        first_term_due_ids: [],
        total_due_amount: 0,
        scholarship_credit_amount: 0,
        total_paid_amount: 0,
        remaining_payable_amount: 0,
        razorpay_payment_verified: false,
        latest_transaction: null,
      };
    }

    const allDues = assignment.student_charges.flatMap((c) => c.student_charge_dues);
    const targetDues =
      firstTermDueIds.length > 0
        ? allDues.filter((d) => firstTermDueIds.includes(d.student_charge_due_id))
        : allDues.filter((d) => d.installment_plan_terms?.term_number === 1);

    const effectiveDues = targetDues.length > 0 ? targetDues : allDues.slice(0, 1);
    const totalDue = roundMoney(effectiveDues.reduce((s, d) => s + Number(d.amount_due), 0));

    let scholarshipCredit = 0;
    let totalPaid = 0;
    let latestTx: any = null;
    for (const due of effectiveDues) {
      for (const alloc of due.payment_allocations || []) {
        const tx = alloc.payment_transactions;
        if (tx && tx.status === 'success') {
          if (tx.gateway_name === 'SCHOLARSHIP_ADJUSTMENT') {
            scholarshipCredit = roundMoney(scholarshipCredit + Number(alloc.allocated_amount));
          } else {
            totalPaid = roundMoney(totalPaid + Number(alloc.allocated_amount));
            if (!latestTx || new Date(tx.created_at) > new Date(latestTx.created_at)) {
              latestTx = tx;
            }
          }
        }
      }
    }

    const remaining = roundMoney(Math.max(0, totalDue - scholarshipCredit - totalPaid));
    const verified =
      effectiveDues.length > 0 &&
      (totalDue === 0 ||
        totalDue <= scholarshipCredit + 0.01 ||
        (remaining <= 0.01 && Boolean(latestTx)));

    return {
      fee_assigned: true,
      student_fee_assignment_id: assignment.student_fee_assignment_id,
      first_term_due_ids: effectiveDues.map((d) => d.student_charge_due_id),
      total_due_amount: totalDue,
      scholarship_credit_amount: scholarshipCredit,
      total_paid_amount: totalPaid,
      remaining_payable_amount: remaining,
      razorpay_payment_verified: verified,
      latest_transaction: latestTx
        ? {
            payment_transaction_id: latestTx.payment_transaction_id,
            gateway_name: latestTx.gateway_name,
            gateway_order_id: latestTx.gateway_order_id,
            gateway_transaction_id: latestTx.gateway_transaction_id,
            amount: Number(latestTx.amount),
            status: latestTx.status,
            transaction_date: latestTx.transaction_date,
          }
        : null,
    };
  }

  /**
   * STAGE 5: Dynamic Onboarding Form Configuration & Prefilled Draft.
   * Unlocked ONLY after offer acceptance + Razorpay payment verification!
   */
  static async getOnboardingFormConfigAndDraft(
    applicationId: string,
    orgId?: string,
    userId?: string | null,
    isParentOnly?: boolean,
  ) {
    const app = await AdmissionRepository.findById(
      applicationId,
      orgId,
      isParentOnly ? userId || undefined : undefined,
    );
    if (!app) throw new ApplicationNotFoundError(applicationId);

    if (!app.students || !app.students.student_enrollments?.[0]) {
      throw new ApplicationValidationError(
        'Provisional student & enrollment not yet created. Accept the offer first.',
      );
    }

    const student = app.students;
    const enrollment = student.student_enrollments[0];
    const persisted = await this.getLatestRecord(applicationId);

    const finStatus = await this.getProvisionalFinanceAndPaymentStatus(
      student.student_id,
      enrollment.enrollment_id,
      persisted?.first_term_due_ids || [],
    );

    if (!finStatus.razorpay_payment_verified) {
      throw new ApplicationValidationError(
        'SIS Onboarding is locked until First-Term Razorpay payment is verified by backend.',
      );
    }

    const parentLink = await prisma.student_parents.findFirst({
      where: { student_id: student.student_id },
      include: { parents: true },
      orderBy: { is_primary_contact: 'desc' },
    });
    const parent = parentLink?.parents || app.leads?.parents || null;

    const [docTypes, uploadedDocs] = await Promise.all([
      prisma.document_types.findMany({
        where: { org_id: app.org_id, is_active: true },
        orderBy: [{ display_order: 'asc' }, { document_name: 'asc' }],
      }),
      prisma.admission_documents.findMany({
        where: { application_id: applicationId },
        orderBy: { uploaded_at: 'desc' },
      }),
    ]);

    const docByType = new Map<string, any>();
    for (const d of uploadedDocs) {
      if (!docByType.has(d.document_type_id)) {
        docByType.set(d.document_type_id, d);
      }
    }

    const uuidNameRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const documents = docTypes
      .filter((dt) => !uuidNameRegex.test((dt.document_name || '').trim()))
      .map((dt) => {
        const existing = docByType.get(dt.document_type_id);
        return {
          document_type_id: dt.document_type_id,
          document_name: dt.document_name,
          description: dt.description || null,
          is_mandatory: dt.is_mandatory,
          uploaded: Boolean(existing),
          document_id: existing?.document_id || null,
          original_file_name: existing?.original_file_name || null,
          verify_status: existing?.verify_status || 'not_uploaded',
          verification_remarks: existing?.verification_remarks || null,
          uploaded_at: existing?.uploaded_at ? existing.uploaded_at.toISOString() : null,
        };
      });

    const draft = persisted?.draft || {};
    const prefilled: OnboardingDraftPayload = {
      student: {
        first_name: draft.student?.first_name ?? student.first_name ?? '',
        last_name: draft.student?.last_name ?? student.last_name ?? '',
        dob:
          draft.student?.dob ??
          (student.dob ? new Date(student.dob).toISOString().slice(0, 10) : ''),
        gender: draft.student?.gender ?? student.gender ?? '',
        blood_group: draft.student?.blood_group ?? '',
        nationality: draft.student?.nationality ?? student.nationality ?? app.nationality ?? '',
      },
      parent: {
        first_name: draft.parent?.first_name ?? parent?.first_name ?? '',
        last_name: draft.parent?.last_name ?? parent?.last_name ?? '',
        phone: draft.parent?.phone ?? parent?.phone ?? '',
        email: draft.parent?.email ?? parent?.email ?? '',
        occupation: draft.parent?.occupation ?? parent?.occupation ?? '',
        relationship: draft.parent?.relationship ?? parentLink?.relationship ?? 'guardian',
      },
      academic_history: {
        previous_school_name:
          draft.academic_history?.previous_school_name ?? app.previous_school_name ?? '',
        previous_school_board:
          draft.academic_history?.previous_school_board ?? app.previous_school_board ?? '',
        previous_grade: draft.academic_history?.previous_grade ?? app.previous_grade ?? '',
        previous_school_year:
          draft.academic_history?.previous_school_year ?? app.previous_school_year ?? '',
        previous_school_address:
          draft.academic_history?.previous_school_address ?? app.previous_school_address ?? '',
      },
      address: {
        residential_line1: draft.address?.residential_line1 ?? '',
        residential_city: draft.address?.residential_city ?? '',
        residential_state: draft.address?.residential_state ?? '',
        residential_postal_code: draft.address?.residential_postal_code ?? '',
        residential_country: draft.address?.residential_country ?? 'India',
        same_as_permanent: draft.address?.same_as_permanent ?? true,
        permanent_line1: draft.address?.permanent_line1 ?? '',
        permanent_city: draft.address?.permanent_city ?? '',
        permanent_state: draft.address?.permanent_state ?? '',
        permanent_postal_code: draft.address?.permanent_postal_code ?? '',
        permanent_country: draft.address?.permanent_country ?? 'India',
      },
      emergency_contact: {
        contact_name: draft.emergency_contact?.contact_name ?? '',
        relationship: draft.emergency_contact?.relationship ?? '',
        phone: draft.emergency_contact?.phone ?? '',
        alternate_phone: draft.emergency_contact?.alternate_phone ?? '',
      },
    };

    const existingConsentMap = new Map<string, OnboardingConsentResponseItem>();
    for (const c of persisted?.consent_responses || []) {
      existingConsentMap.set(c.consent_key, c);
    }

    const consents = INSTITUTIONAL_CONSENT_DEFINITIONS.map((def) => {
      const resp = existingConsentMap.get(def.consent_key);
      return {
        ...def,
        choice: (resp?.choice || 'unanswered') as ConsentChoice,
        responded_at: resp?.responded_at || null,
      };
    });

    const isConfirmed =
      persisted?.confirmation_status === 'confirmed' ||
      (enrollment.remarks || '').includes('[CONFIRMATION_STATUS:confirmed]');

    return {
      application_id: app.application_id,
      application_number: app.application_number,
      student_id: student.student_id,
      admission_no: student.admission_no,
      enrollment_id: enrollment.enrollment_id,
      confirmation_status: (isConfirmed
        ? 'confirmed'
        : 'provisional') as EnrollmentConfirmationStatus,
      student_fee_assignment_id: finStatus.student_fee_assignment_id,
      academic_year_name:
        app.leads?.academic_year_grades?.academic_years?.academic_year_name ||
        app.academic_years?.academic_year_name ||
        null,
      grade_name: app.leads?.academic_year_grades?.grades?.grade_name || null,
      onboarding_status: isConfirmed
        ? 'completed'
        : persisted?.onboarding_status === 'completed'
          ? 'completed'
          : 'in_progress',
      started_at: persisted?.started_at || new Date().toISOString(),
      submitted_at: persisted?.submitted_at || null,
      completed_at: persisted?.completed_at || null,
      enrollment: {
        enrollment_id: enrollment.enrollment_id,
        confirmation_status: isConfirmed ? 'confirmed' : 'provisional',
        status: enrollment.status,
        enrollment_date: enrollment.enrollment_date,
        section_id: enrollment.section_id,
        section_name: enrollment.sections?.section_name || null,
      },
      form_data: prefilled,
      documents,
      consents,
      validation_summary: {
        missing_mandatory_documents: documents
          .filter((d) => d.is_mandatory && !d.uploaded)
          .map((d) => d.document_name),
        missing_mandatory_consents: consents
          .filter((c) => c.is_mandatory && c.choice !== 'agree')
          .map((c) => c.title),
      },
    };
  }

  /**
   * Save Onboarding Draft without confirming enrollment.
   */
  static async saveOnboardingDraft(
    applicationId: string,
    actorId: string | null,
    payload: OnboardingDraftPayload,
    orgId?: string,
    isParentOnly?: boolean,
  ) {
    const app = await AdmissionRepository.findById(
      applicationId,
      orgId,
      isParentOnly ? actorId || undefined : undefined,
    );
    if (!app) throw new ApplicationNotFoundError(applicationId);

    const existing = await this.getLatestRecord(applicationId);
    const nowIso = new Date().toISOString();

    const incomingBloodGroup = payload.student?.blood_group;
    if (
      incomingBloodGroup !== undefined &&
      incomingBloodGroup !== null &&
      String(incomingBloodGroup).trim() !== '' &&
      !(VALID_BLOOD_GROUPS as readonly string[]).includes(String(incomingBloodGroup).trim())
    ) {
      throw new ApplicationValidationError(
        `Invalid Blood Group "${incomingBloodGroup}". Allowed values: ${VALID_BLOOD_GROUPS.join(', ')}.`,
      );
    }

    const studentIdForAudit = app.students?.student_id || existing?.student_id || null;
    const mergedConsents = this.mergeConsentResponses(
      existing?.consent_responses || [],
      payload.consents || [],
      actorId,
      nowIso,
      app.org_id,
      studentIdForAudit,
    );

    const preservedStudentDraft = { ...(existing?.draft?.student || {}) };
    if (payload.student) {
      for (const [k, v] of Object.entries(payload.student)) {
        if (v !== undefined) {
          (preservedStudentDraft as any)[k] = v;
        }
      }
    }

    const nextRecord: PersistedOnboardingRecord = {
      onboarding_status:
        existing?.confirmation_status === 'confirmed' ? 'completed' : 'in_progress',
      confirmation_status: existing?.confirmation_status || 'provisional',
      student_id: app.students?.student_id || existing?.student_id || null,
      admission_no: app.students?.admission_no || existing?.admission_no || null,
      parent_id: app.leads?.parent_id || existing?.parent_id || null,
      enrollment_id:
        app.students?.student_enrollments?.[0]?.enrollment_id || existing?.enrollment_id || null,
      student_fee_assignment_id: existing?.student_fee_assignment_id || null,
      first_term_due_ids: existing?.first_term_due_ids || [],
      section_id: existing?.section_id || null,
      section_name: existing?.section_name || null,
      started_at: existing?.started_at || nowIso,
      submitted_at: existing?.submitted_at || null,
      completed_at: existing?.completed_at || null,
      draft: {
        student: preservedStudentDraft,
        parent: { ...(existing?.draft?.parent || {}), ...(payload.parent || {}) },
        academic_history: {
          ...(existing?.draft?.academic_history || {}),
          ...(payload.academic_history || {}),
        },
        address: { ...(existing?.draft?.address || {}), ...(payload.address || {}) },
        emergency_contact: {
          ...(existing?.draft?.emergency_contact || {}),
          ...(payload.emergency_contact || {}),
        },
      },
      consent_responses: mergedConsents,
    };

    if (app.students?.student_id) {
      await prisma.students.update({
        where: { student_id: app.students.student_id },
        data: {
          onboarding_status:
            existing?.confirmation_status === 'confirmed' ? 'completed' : 'in_progress',
          onboarding_started_at: app.students.onboarding_started_at || new Date(),
          updated_at: new Date(),
        },
      });
    }

    await this.saveRecord({
      app,
      actorId,
      type: TYPE_ONBOARDING_RECORD,
      title: 'Onboarding Draft Saved',
      message: 'Onboarding draft saved successfully.',
      record: nextRecord,
    });

    return this.getOnboardingFormConfigAndDraft(applicationId, orgId, actorId, isParentOnly);
  }

  /**
   * STAGE 6: Submit Onboarding & Confirm Final Enrollment on the SAME enrollment_id
   * + Generate Permanent Alphanumeric Admission Number (<ORG_PREFIX>_<YEAR>_<SEQ>).
   */
  static async submitOnboardingAndFinalizeEnrollment(
    applicationId: string,
    actorId: string | null,
    payload: OnboardingDraftPayload,
    orgId?: string,
    isParentOnly?: boolean,
  ) {
    const app = await AdmissionRepository.findById(
      applicationId,
      orgId,
      isParentOnly ? actorId || undefined : undefined,
    );
    if (!app) throw new ApplicationNotFoundError(applicationId);

    if (!app.admission_decisions || app.admission_decisions.decision_status !== 'approved') {
      throw new ApplicationValidationError('Admission application must be approved.');
    }

    const currentConfig = await this.getOnboardingFormConfigAndDraft(
      applicationId,
      orgId,
      actorId,
      isParentOnly,
    );

    // 1. Validate mandatory profile fields
    const mergedStudent = { ...currentConfig.form_data.student, ...(payload.student || {}) };
    const mergedParent = { ...currentConfig.form_data.parent, ...(payload.parent || {}) };
    const mergedAcademic = {
      ...currentConfig.form_data.academic_history,
      ...(payload.academic_history || {}),
    };
    const mergedAddress = { ...currentConfig.form_data.address, ...(payload.address || {}) };
    const mergedEmergency = {
      ...currentConfig.form_data.emergency_contact,
      ...(payload.emergency_contact || {}),
    };

    const missingFields: string[] = [];
    if (!mergedStudent.first_name?.trim()) missingFields.push('Student First Name');
    if (!mergedStudent.dob?.trim()) missingFields.push('Student Date of Birth');
    if (!mergedStudent.gender?.trim()) missingFields.push('Student Gender');
    if (!mergedStudent.blood_group?.trim()) {
      missingFields.push('Student Blood Group');
    } else if (
      !(VALID_BLOOD_GROUPS as readonly string[]).includes(mergedStudent.blood_group.trim())
    ) {
      throw new ApplicationValidationError(
        `Invalid Blood Group "${mergedStudent.blood_group}". Allowed values: ${VALID_BLOOD_GROUPS.join(', ')}.`,
      );
    }
    if (!mergedParent.first_name?.trim()) missingFields.push('Parent First Name');
    if (!mergedParent.phone?.trim()) missingFields.push('Parent Phone');
    if (!mergedParent.relationship?.trim()) missingFields.push('Parent Relationship');
    if (missingFields.length > 0) {
      throw new ApplicationValidationError(
        `Please complete mandatory onboarding fields: ${missingFields.join(', ')}`,
      );
    }

    // 2. Validate mandatory documents uploaded
    const missingDocs = currentConfig.documents.filter((d) => d.is_mandatory && !d.uploaded);
    if (missingDocs.length > 0) {
      throw new ApplicationValidationError(
        `Please upload all mandatory documents before submitting onboarding: ${missingDocs.map((d) => d.document_name).join(', ')}`,
      );
    }

    // 3. Validate mandatory consents (optional never auto-agreed)
    const nowIso = new Date().toISOString();
    const existingRecord = await this.getLatestRecord(applicationId);
    const mergedConsents = this.mergeConsentResponses(
      existingRecord?.consent_responses || [],
      payload.consents || [],
      actorId,
      nowIso,
      app.org_id,
      currentConfig.student_id,
    );
    const consentByKey = new Map(mergedConsents.map((c) => [c.consent_key, c]));
    const missingConsents = INSTITUTIONAL_CONSENT_DEFINITIONS.filter(
      (def) => def.is_mandatory && consentByKey.get(def.consent_key)?.choice !== 'agree',
    );
    if (missingConsents.length > 0) {
      throw new ApplicationValidationError(
        `Mandatory consent agreement required: ${missingConsents.map((c) => c.title).join(', ')}`,
      );
    }

    const aygId = app.leads?.academic_year_grade_id;
    if (!aygId) {
      throw new ApplicationValidationError('Academic Year and Grade mapping is missing.');
    }

    const authorUuid = isValidUuid(actorId) ? actorId : undefined;
    const retainedEnrollmentId = currentConfig.enrollment_id;

    // Generate Permanent Alphanumeric Admission Number (<ORG_PREFIX>_<AY_YEAR>_<6-DIGIT-SEQ>) once upon valid onboarding submission
    let permanentAdmissionNo = currentConfig.admission_no;
    const isAlreadyPermanent = permanentAdmissionNo && !permanentAdmissionNo.startsWith('PROV-');

    if (!isAlreadyPermanent) {
      const orgCodeRaw = (app.organizations as any)?.org_code || 'EDL';
      const prefix =
        orgCodeRaw
          .replace(/[^A-Za-z0-9]/g, '')
          .toUpperCase()
          .slice(0, 6) || 'EDL';
      const ayStartDate = app.academic_years?.start_date
        ? new Date(app.academic_years.start_date)
        : new Date();
      const ayYear = ayStartDate.getFullYear();

      let seq =
        (await prisma.students.count({
          where: {
            org_id: app.org_id,
            NOT: { admission_no: { startsWith: 'PROV-' } },
          },
        })) + 1;
      let candidate = `${prefix}_${ayYear}_${String(seq).padStart(6, '0')}`;
      let attempts = 0;
      while (attempts < 25) {
        const dup = await prisma.students.findFirst({
          where: { org_id: app.org_id, admission_no: candidate },
        });
        if (!dup) break;
        seq += 1;
        candidate = `${prefix}_${ayYear}_${String(seq).padStart(6, '0')}`;
        attempts += 1;
      }
      permanentAdmissionNo = candidate;
    }

    // 4. Atomic Transaction: persist validated onboarding profile updates AND automatically finalize student & enrollment (ENROLLED)
    const txResult = await prisma.$transaction(
      async (tx) => {
        const submittedAtDate = existingRecord?.submitted_at
          ? new Date(existingRecord.submitted_at)
          : new Date();
        const startedAtDate = existingRecord?.started_at
          ? new Date(existingRecord.started_at)
          : submittedAtDate;
        const completedAtDate = existingRecord?.completed_at
          ? new Date(existingRecord.completed_at)
          : submittedAtDate;

        const student = await tx.students.update({
          where: { student_id: currentConfig.student_id },
          data: {
            admission_no: permanentAdmissionNo,
            status: 'active',
            first_name: mergedStudent.first_name!.trim(),
            last_name: mergedStudent.last_name?.trim() || null,
            dob: mergedStudent.dob ? new Date(mergedStudent.dob) : undefined,
            gender: (mergedStudent.gender as any) || undefined,
            nationality: mergedStudent.nationality?.trim() || null,
            onboarding_status: 'completed',
            onboarding_started_at: startedAtDate,
            onboarding_submitted_at: submittedAtDate,
            onboarding_completed_at: completedAtDate,
            updated_at: new Date(),
            updated_by: authorUuid,
          },
        });

        const parentLink = await tx.student_parents.findFirst({
          where: { student_id: student.student_id },
          orderBy: { is_primary_contact: 'desc' },
        });
        if (parentLink) {
          await tx.parents.update({
            where: { parent_id: parentLink.parent_id },
            data: {
              first_name: mergedParent.first_name!.trim(),
              last_name: mergedParent.last_name?.trim() || null,
              phone: mergedParent.phone!.trim(),
              email: mergedParent.email?.trim() || null,
              occupation: mergedParent.occupation?.trim() || null,
              updated_at: new Date(),
              updated_by: authorUuid,
            },
          });
        }

        await tx.admissions_applications.update({
          where: { application_id: applicationId },
          data: {
            nationality: mergedStudent.nationality?.trim() || null,
            previous_school_name: mergedAcademic.previous_school_name?.trim() || null,
            previous_school_board: mergedAcademic.previous_school_board?.trim() || null,
            previous_grade: mergedAcademic.previous_grade?.trim() || null,
            previous_school_year: mergedAcademic.previous_school_year?.trim() || null,
            previous_school_address: mergedAcademic.previous_school_address?.trim() || null,
            updated_at: new Date(),
            updated_by: authorUuid,
          },
        });

        if (app.lead_id) {
          await tx.leads.update({
            where: { lead_id: app.lead_id },
            data: {
              stage: 'enrolled',
              updated_at: new Date(),
              updated_by: authorUuid,
            },
          });
        }

        // Persist residential & permanent addresses idempotently into SIS addresses + student_address_links
        if (mergedAddress.residential_line1?.trim() && mergedAddress.residential_city?.trim()) {
          const existingResLink = await tx.student_address_links.findFirst({
            where: { student_id: student.student_id, address_type: 'residential' },
          });
          let residentialAddressId: string;
          if (existingResLink) {
            await tx.addresses.update({
              where: { address_id: existingResLink.address_id },
              data: {
                address_line_1: mergedAddress.residential_line1.trim(),
                city: mergedAddress.residential_city.trim(),
                state: mergedAddress.residential_state?.trim() || null,
                postal_code: mergedAddress.residential_postal_code?.trim() || null,
                updated_at: new Date(),
              },
            });
            residentialAddressId = existingResLink.address_id;
          } else {
            const createdAddr = await tx.addresses.create({
              data: {
                org_id: app.org_id,
                address_line_1: mergedAddress.residential_line1.trim(),
                city: mergedAddress.residential_city.trim(),
                state: mergedAddress.residential_state?.trim() || null,
                postal_code: mergedAddress.residential_postal_code?.trim() || null,
              },
            });
            residentialAddressId = createdAddr.address_id;
            await tx.student_address_links.create({
              data: {
                student_id: student.student_id,
                address_id: residentialAddressId,
                address_type: 'residential',
                is_primary: true,
              },
            });
          }

          const existingPermLink = await tx.student_address_links.findFirst({
            where: { student_id: student.student_id, address_type: 'permanent' },
          });

          if (mergedAddress.same_as_permanent !== false) {
            if (!existingPermLink) {
              await tx.student_address_links.create({
                data: {
                  student_id: student.student_id,
                  address_id: residentialAddressId,
                  address_type: 'permanent',
                  is_primary: false,
                },
              });
            }
          } else if (
            mergedAddress.permanent_line1?.trim() &&
            mergedAddress.permanent_city?.trim()
          ) {
            if (existingPermLink && existingPermLink.address_id !== residentialAddressId) {
              await tx.addresses.update({
                where: { address_id: existingPermLink.address_id },
                data: {
                  address_line_1: mergedAddress.permanent_line1.trim(),
                  city: mergedAddress.permanent_city.trim(),
                  state: mergedAddress.permanent_state?.trim() || null,
                  postal_code: mergedAddress.permanent_postal_code?.trim() || null,
                  updated_at: new Date(),
                },
              });
            } else if (!existingPermLink) {
              const permAddr = await tx.addresses.create({
                data: {
                  org_id: app.org_id,
                  address_line_1: mergedAddress.permanent_line1.trim(),
                  city: mergedAddress.permanent_city.trim(),
                  state: mergedAddress.permanent_state?.trim() || null,
                  postal_code: mergedAddress.permanent_postal_code?.trim() || null,
                },
              });
              await tx.student_address_links.create({
                data: {
                  student_id: student.student_id,
                  address_id: permAddr.address_id,
                  address_type: 'permanent',
                  is_primary: false,
                },
              });
            }
          }
        }

        // Persist primary emergency contact idempotently into student_emergency_contacts
        if (mergedEmergency.contact_name?.trim() && mergedEmergency.phone?.trim()) {
          await tx.student_emergency_contacts.upsert({
            where: {
              student_id_priority: {
                student_id: student.student_id,
                priority: 1,
              },
            },
            create: {
              student_id: student.student_id,
              contact_name: mergedEmergency.contact_name.trim(),
              relationship: mergedEmergency.relationship?.trim() || null,
              phone: mergedEmergency.phone.trim(),
              alternate_phone: mergedEmergency.alternate_phone?.trim() || null,
              priority: 1,
              pickup_authorized: true,
            },
            update: {
              contact_name: mergedEmergency.contact_name.trim(),
              relationship: mergedEmergency.relationship?.trim() || null,
              phone: mergedEmergency.phone.trim(),
              alternate_phone: mergedEmergency.alternate_phone?.trim() || null,
              updated_at: new Date(),
            },
          });
        }

        const assignedRollNo = await RollNumberService.resolveMissingRollNumberForConfirmationInTx(
          tx,
          retainedEnrollmentId,
        );

        const enrollment = await tx.student_enrollments.update({
          where: { enrollment_id: retainedEnrollmentId },
          data: {
            status: 'active',
            ...(assignedRollNo ? { roll_number: assignedRollNo } : {}),
            remarks: `[CONFIRMATION_STATUS:confirmed] Student registered upon onboarding submission (${permanentAdmissionNo})`,
            updated_at: new Date(),
            updated_by: authorUuid,
          },
          include: { sections: true },
        });

        return { student, enrollment };
      },
      { maxWait: 15000, timeout: 30000 },
    );

    const submittedRecord: PersistedOnboardingRecord = {
      onboarding_status: 'completed',
      confirmation_status: 'confirmed',
      student_id: txResult.student.student_id,
      admission_no: txResult.student.admission_no,
      parent_id: existingRecord?.parent_id || app.leads?.parent_id || null,
      enrollment_id: retainedEnrollmentId,
      student_fee_assignment_id: currentConfig.student_fee_assignment_id,
      first_term_due_ids: existingRecord?.first_term_due_ids || [],
      section_id: txResult.enrollment?.section_id || null,
      section_name: txResult.enrollment?.sections?.section_name || null,
      started_at: existingRecord?.started_at || nowIso,
      submitted_at: existingRecord?.submitted_at || nowIso,
      completed_at: existingRecord?.completed_at || nowIso,
      draft: {
        student: mergedStudent,
        parent: mergedParent,
        academic_history: mergedAcademic,
        address: mergedAddress,
        emergency_contact: mergedEmergency,
      },
      consent_responses: mergedConsents,
    };

    await this.saveRecord({
      app,
      actorId,
      type: TYPE_ONBOARDING_RECORD,
      title: `Congratulations! Student Successfully Registered (${txResult.student.admission_no})`,
      message: `${txResult.student.first_name} completed onboarding & consent and is now officially ENROLLED (${txResult.student.admission_no}).`,
      record: submittedRecord,
      actionUrl: '/app/parent/children',
    });

    // Non-critical secondary celebration & portal-activation notifications run post-response
    // so onboarding submission returns immediately after the durable DB commit.
    void Promise.allSettled([
      this.saveRecord({
        app,
        actorId,
        type: TYPE_ENROLLMENT_COMPLETED,
        title: `Student Registered & ENROLLED (${txResult.student.admission_no})`,
        message: `${txResult.student.first_name} is officially enrolled for ${currentConfig.academic_year_name || 'Academic Year'}.`,
        record: submittedRecord,
        actionUrl: '/app/parent/children',
      }),
      AdmissionOnboardingWorkflowService.recordOnboardingActivated({
        applicationId,
        actorId,
        studentId: txResult.student.student_id,
        admissionNo: txResult.student.admission_no || '',
        parentId: submittedRecord.parent_id,
        enrollmentId: retainedEnrollmentId,
      }),
    ]).catch((bgErr) => {
      logger.warn('Non-fatal post-registration notification error', {
        applicationId,
        error: bgErr?.message,
      });
    });

    return {
      success: true,
      onboarding_status: submittedRecord.onboarding_status,
      confirmation_status: submittedRecord.confirmation_status,
      awaiting_admin_confirmation: false,
      student: {
        student_id: txResult.student.student_id,
        admission_no: txResult.student.admission_no,
        first_name: txResult.student.first_name,
        last_name: txResult.student.last_name,
        status: txResult.student.status,
      },
      enrollment: {
        enrollment_id: retainedEnrollmentId,
        confirmation_status: submittedRecord.confirmation_status,
        academic_year_name: currentConfig.academic_year_name,
        grade_name: currentConfig.grade_name,
        section_id: txResult.enrollment?.section_id || null,
        section_name: txResult.enrollment?.sections?.section_name || null,
        roll_number: txResult.enrollment?.roll_number || null,
        status: txResult.enrollment?.status || 'active',
        enrollment_date: txResult.enrollment?.enrollment_date || null,
      },
    };
  }

  /**
   * STAGE 6 (Admin Only): Final Admin Enrolment Confirmation.
   * Enforces:
   * 1. Approved decision + Accepted offer + Verified Q1 Razorpay payment
   * 2. Onboarding submitted + Mandatory consents agreed
   * 3. All mandatory document_types uploaded AND verified (verify_status === 'verified')
   * 4. Updates SAME provisional student_enrollments row to confirmed + generates permanent Admission Number.
   */
  static async confirmEnrolmentByAdmin(
    applicationId: string,
    actorId: string | null,
    orgId?: string,
  ) {
    const app = await AdmissionRepository.findById(applicationId, orgId);
    if (!app) throw new ApplicationNotFoundError(applicationId);

    if (!app.admission_decisions || app.admission_decisions.decision_status !== 'approved') {
      throw new ApplicationValidationError('Admission application must be approved.');
    }

    const currentConfig = await this.getOnboardingFormConfigAndDraft(
      applicationId,
      app.org_id,
      actorId,
      false,
    );

    if (!currentConfig.student_fee_assignment_id) {
      throw new ApplicationValidationError(
        'Finance Fee Structure must be assigned to the provisional enrollment before confirming enrolment.',
      );
    }

    const financeStatus = await this.getProvisionalFinanceAndPaymentStatus(
      currentConfig.student_id,
      currentConfig.enrollment_id,
      (await this.getLatestRecord(applicationId))?.first_term_due_ids || [],
    );
    if (!financeStatus.razorpay_payment_verified) {
      throw new ApplicationValidationError(
        'First-term payment must be verified in Finance before confirming final enrolment.',
      );
    }

    const existingRecord = await this.getLatestRecord(applicationId);
    if (
      existingRecord?.onboarding_status !== 'submitted' &&
      existingRecord?.onboarding_status !== 'completed'
    ) {
      throw new ApplicationValidationError(
        `Parent must complete and submit the SIS Onboarding & Consent form before final enrolment (current status: ${existingRecord?.onboarding_status || 'in_progress'}).`,
      );
    }

    // Verify all mandatory documents are uploaded AND verified by staff
    const unverifiedMandatoryDocs = currentConfig.documents.filter(
      (d) => d.is_mandatory && d.verify_status !== 'verified',
    );
    if (unverifiedMandatoryDocs.length > 0) {
      throw new ApplicationValidationError(
        `Mandatory documents must be verified before confirming enrolment: ${unverifiedMandatoryDocs.map((d) => `${d.document_name} (${d.verify_status})`).join(', ')}`,
      );
    }

    // Verify mandatory consents
    const consentByKey = new Map(
      (existingRecord?.consent_responses || []).map((c) => [c.consent_key, c]),
    );
    const missingConsents = INSTITUTIONAL_CONSENT_DEFINITIONS.filter(
      (def) => def.is_mandatory && consentByKey.get(def.consent_key)?.choice !== 'agree',
    );
    if (missingConsents.length > 0) {
      throw new ApplicationValidationError(
        `Mandatory consent agreement required: ${missingConsents.map((c) => c.title).join(', ')}`,
      );
    }

    const authorUuid = isValidUuid(actorId) ? actorId : undefined;
    const retainedEnrollmentId = currentConfig.enrollment_id;
    const nowIso = new Date().toISOString();

    // Generate Permanent Alphanumeric Admission Number (<ORG_PREFIX>_<AY_YEAR>_<6-DIGIT-SEQ>) once at final confirmation
    let permanentAdmissionNo = currentConfig.admission_no;
    const isAlreadyPermanent = permanentAdmissionNo && !permanentAdmissionNo.startsWith('PROV-');

    if (!isAlreadyPermanent) {
      const orgCodeRaw = (app.organizations as any)?.org_code || 'EDL';
      const prefix =
        orgCodeRaw
          .replace(/[^A-Za-z0-9]/g, '')
          .toUpperCase()
          .slice(0, 6) || 'EDL';
      const ayStartDate = app.academic_years?.start_date
        ? new Date(app.academic_years.start_date)
        : new Date();
      const ayYear = ayStartDate.getFullYear();

      let seq =
        (await prisma.students.count({
          where: {
            org_id: app.org_id,
            NOT: { admission_no: { startsWith: 'PROV-' } },
          },
        })) + 1;
      let candidate = `${prefix}_${ayYear}_${String(seq).padStart(6, '0')}`;
      let attempts = 0;
      while (attempts < 25) {
        const dup = await prisma.students.findFirst({
          where: { org_id: app.org_id, admission_no: candidate },
        });
        if (!dup) break;
        seq += 1;
        candidate = `${prefix}_${ayYear}_${String(seq).padStart(6, '0')}`;
        attempts += 1;
      }
      permanentAdmissionNo = candidate;
    }

    const txResult = await prisma.$transaction(
      async (tx) => {
        const student = await tx.students.update({
          where: { student_id: currentConfig.student_id },
          data: {
            admission_no: permanentAdmissionNo,
            status: 'active',
            updated_at: new Date(),
            updated_by: authorUuid,
          },
        });

        const assignedRollNo = await RollNumberService.resolveMissingRollNumberForConfirmationInTx(
          tx,
          retainedEnrollmentId,
        );

        const enrollment = await tx.student_enrollments.update({
          where: { enrollment_id: retainedEnrollmentId },
          data: {
            status: 'active',
            ...(assignedRollNo ? { roll_number: assignedRollNo } : {}),
            remarks: `[CONFIRMATION_STATUS:confirmed] Final enrollment confirmed by Admin (${permanentAdmissionNo})`,
            updated_at: new Date(),
            updated_by: authorUuid,
          },
          include: { sections: true },
        });

        if (app.lead_id) {
          await tx.leads.update({
            where: { lead_id: app.lead_id },
            data: {
              stage: 'enrolled',
              updated_at: new Date(),
              updated_by: authorUuid,
            },
          });
        }

        return { student, enrollment };
      },
      { maxWait: 15000, timeout: 30000 },
    );

    const completedRecord: PersistedOnboardingRecord = {
      onboarding_status: 'completed',
      confirmation_status: 'confirmed',
      student_id: txResult.student.student_id,
      admission_no: txResult.student.admission_no,
      parent_id: existingRecord?.parent_id || app.leads?.parent_id || null,
      enrollment_id: txResult.enrollment.enrollment_id,
      student_fee_assignment_id: currentConfig.student_fee_assignment_id,
      first_term_due_ids: existingRecord?.first_term_due_ids || [],
      section_id: txResult.enrollment.section_id || null,
      section_name: txResult.enrollment.sections?.section_name || null,
      started_at: existingRecord?.started_at || nowIso,
      submitted_at: existingRecord?.submitted_at || nowIso,
      completed_at: nowIso,
      draft: existingRecord?.draft || {},
      consent_responses: existingRecord?.consent_responses || [],
    };

    await this.saveRecord({
      app,
      actorId,
      type: TYPE_ONBOARDING_RECORD,
      title: `Final Enrollment Confirmed (${txResult.student.admission_no})`,
      message: `Student ${txResult.student.first_name} confirmed on enrollment ${txResult.enrollment.enrollment_id} with Admission No ${txResult.student.admission_no}.`,
      record: completedRecord,
      actionUrl: '/app/parent/children',
    });

    await this.saveRecord({
      app,
      actorId,
      type: TYPE_ENROLLMENT_COMPLETED,
      title: `Congratulations! Student Enrolment Completed (${txResult.student.admission_no})`,
      message: `${txResult.student.first_name} is officially enrolled for ${currentConfig.academic_year_name || 'Academic Year'}.`,
      record: completedRecord,
      actionUrl: '/app/parent/children',
    });

    await AdmissionOnboardingWorkflowService.recordOnboardingActivated({
      applicationId,
      actorId,
      studentId: txResult.student.student_id,
      admissionNo: txResult.student.admission_no || '',
      parentId: completedRecord.parent_id,
      enrollmentId: txResult.enrollment.enrollment_id,
    });

    return {
      success: true,
      onboarding_status: 'completed' as OnboardingLifecycleStatus,
      confirmation_status: 'confirmed' as EnrollmentConfirmationStatus,
      student: {
        student_id: txResult.student.student_id,
        admission_no: txResult.student.admission_no,
        first_name: txResult.student.first_name,
        last_name: txResult.student.last_name,
        status: txResult.student.status,
      },
      enrollment: {
        enrollment_id: txResult.enrollment.enrollment_id,
        confirmation_status: 'confirmed' as EnrollmentConfirmationStatus,
        academic_year_name: currentConfig.academic_year_name,
        grade_name: currentConfig.grade_name,
        section_id: txResult.enrollment.section_id,
        section_name: txResult.enrollment.sections?.section_name || null,
        roll_number: txResult.enrollment.roll_number || null,
        status: txResult.enrollment.status,
        enrollment_date: txResult.enrollment.enrollment_date,
      },
    };
  }

  /**
   * Resolves the authoritative Academic Year & Grade context for an application.
   * Ensures `app.academic_year_id` takes precedence when `leads.academic_year_grade_id`
   * points to a different academic year, while preserving strict org_id tenant isolation.
   */
  static async resolveApplicationAcademicYearGradeContext(app: any): Promise<{
    academic_year_id: string;
    grade_id: string;
    academic_year_grade_id: string;
    grade_name: string | null;
    academic_year_name: string | null;
  }> {
    const leadAyg = app.leads?.academic_year_grades || null;
    const enrollmentAyg = app.students?.student_enrollments?.[0]?.academic_year_grades || null;

    const targetAcademicYearId: string | null =
      app.academic_year_id || leadAyg?.academic_year_id || enrollmentAyg?.academic_year_id || null;
    const targetGradeId: string | null = leadAyg?.grade_id || enrollmentAyg?.grade_id || null;

    let resolvedAyg: any = null;
    if (leadAyg && (!targetAcademicYearId || leadAyg.academic_year_id === targetAcademicYearId)) {
      resolvedAyg = leadAyg;
    } else if (
      enrollmentAyg &&
      (!targetAcademicYearId || enrollmentAyg.academic_year_id === targetAcademicYearId)
    ) {
      resolvedAyg = enrollmentAyg;
    } else if (targetAcademicYearId && targetGradeId) {
      resolvedAyg = await prisma.academic_year_grades.findFirst({
        where: {
          academic_year_id: targetAcademicYearId,
          grade_id: targetGradeId,
          academic_years: { org_id: app.org_id },
        },
        include: { grades: true, academic_years: true },
      });
    }
    if (!resolvedAyg) {
      resolvedAyg = enrollmentAyg || leadAyg || null;
    }

    if (!resolvedAyg?.academic_year_grade_id) {
      throw new ApplicationValidationError(
        'Academic Year and Grade mapping is missing for this application. Map the applicant to an Academic Year Grade first.',
      );
    }

    return {
      academic_year_id: resolvedAyg.academic_year_id,
      grade_id: resolvedAyg.grade_id,
      academic_year_grade_id: resolvedAyg.academic_year_grade_id,
      grade_name: resolvedAyg.grades?.grade_name || null,
      academic_year_name:
        resolvedAyg.academic_years?.academic_year_name ||
        app.academic_years?.academic_year_name ||
        null,
    };
  }

  /**
   * Validates that a given fee_structure_id exists in the application's org,
   * is published, and has configured fee components.
   * Allows Admin to explicitly pick any published Finance fee structure in the org.
   */
  static async validatePublishedFeeStructureForApplication(app: any, feeStructureId: string) {
    const feeStructure = await prisma.fee_structures.findFirst({
      where: {
        fee_structure_id: feeStructureId,
        status: 'published',
        academic_year_grades: {
          academic_years: {
            org_id: app.org_id,
          },
        },
      },
      include: {
        fee_components: { orderBy: { display_order: 'asc' } },
        academic_year_grades: { include: { grades: true, academic_years: true } },
      },
    });

    if (!feeStructure) {
      throw new ApplicationValidationError(
        'Selected Fee Structure was not found in this school or is not published.',
      );
    }

    if (!feeStructure.fee_components || feeStructure.fee_components.length === 0) {
      throw new ApplicationValidationError(
        'Selected Fee Structure has no configured fee components.',
      );
    }

    return feeStructure;
  }

  /**
   * Admin Discovery: List published Finance Fee Structures & Installment Plans
   * Returns exact (academic_year_id, grade_id) matches plus all published org fee structures
   * so Admin can explicitly pick the desired structure without auto-assignment.
   */
  static async getPublishedFeeStructuresForApplication(applicationId: string, orgId?: string) {
    const app = await AdmissionRepository.findById(applicationId, orgId);
    if (!app) throw new ApplicationNotFoundError(applicationId);

    let aygContext: {
      academic_year_id: string;
      grade_id: string;
      academic_year_grade_id: string;
      grade_name: string | null;
      academic_year_name: string | null;
    } | null = null;
    try {
      aygContext = await this.resolveApplicationAcademicYearGradeContext(app);
    } catch {
      aygContext = null;
    }

    const [allPublishedStructures, installmentPlans] = await Promise.all([
      prisma.fee_structures.findMany({
        where: {
          status: 'published',
          academic_year_grades: {
            academic_years: {
              org_id: app.org_id,
            },
          },
        },
        include: {
          fee_components: { orderBy: { display_order: 'asc' } },
          academic_year_grades: {
            include: { grades: true, academic_years: true },
          },
        },
        orderBy: [{ updated_at: 'desc' }],
      }),
      prisma.installment_plans.findMany({
        where: {
          org_id: app.org_id,
          status: 'published',
        },
        include: {
          installment_plan_terms: { orderBy: { term_number: 'asc' } },
        },
        orderBy: { created_at: 'asc' },
      }),
    ]);

    const mapStructure = (fs: any, isExactMatch: boolean) => ({
      fee_structure_id: fs.fee_structure_id,
      name: fs.name,
      description: fs.description,
      status: fs.status,
      academic_year_id: fs.academic_year_grades?.academic_year_id || null,
      grade_id: fs.academic_year_grades?.grade_id || null,
      academic_year_grade_id: fs.academic_year_grade_id,
      grade_name: fs.academic_year_grades?.grades?.grade_name || null,
      academic_year_name: fs.academic_year_grades?.academic_years?.academic_year_name || null,
      is_exact_match: isExactMatch,
      components: (fs.fee_components || []).map((c: any) => ({
        fee_component_id: c.fee_component_id,
        component_name: c.component_name,
        component_code: c.component_code,
        amount: Number(c.amount),
        is_mandatory: c.is_mandatory,
      })),
    });

    const exactMatches = aygContext
      ? allPublishedStructures.filter(
          (fs) =>
            fs.academic_year_grades?.academic_year_id === aygContext!.academic_year_id &&
            fs.academic_year_grades?.grade_id === aygContext!.grade_id,
        )
      : [];

    const allMapped = allPublishedStructures.map((fs) => {
      const isExact = Boolean(
        aygContext &&
        fs.academic_year_grades?.academic_year_id === aygContext.academic_year_id &&
        fs.academic_year_grades?.grade_id === aygContext.grade_id,
      );
      return mapStructure(fs, isExact);
    });

    let diagnosticHint: string | null = null;
    if (exactMatches.length === 0 && aygContext) {
      const [anyStatusMatch, otherYearMatch] = await Promise.all([
        prisma.fee_structures.findFirst({
          where: {
            academic_year_grades: {
              academic_years: {
                org_id: app.org_id,
                academic_year_id: aygContext.academic_year_id,
              },
              grade_id: aygContext.grade_id,
            },
          },
          select: { name: true, status: true },
        }),
        Promise.resolve(
          allPublishedStructures.find(
            (fs) => fs.academic_year_grades?.grade_id === aygContext!.grade_id,
          ) || null,
        ),
      ]);

      if (anyStatusMatch) {
        diagnosticHint = `Found "${anyStatusMatch.name}" in "${anyStatusMatch.status}" status for ${aygContext.grade_name || 'this Grade'} (${aygContext.academic_year_name || 'this Academic Year'}). You can publish it or pick another published structure below.`;
      } else if (otherYearMatch) {
        const otherAyName =
          otherYearMatch.academic_year_grades?.academic_years?.academic_year_name ||
          'another Academic Year';
        diagnosticHint = `No exact match for ${aygContext.grade_name || 'this Grade'} in ${aygContext.academic_year_name || 'this Academic Year'} (found "${otherYearMatch.name}" under ${otherAyName} — selectable below).`;
      }
    }

    return {
      application_id: app.application_id,
      academic_year_id: aygContext?.academic_year_id || app.academic_year_id,
      grade_id: aygContext?.grade_id || null,
      academic_year_grade_id: aygContext?.academic_year_grade_id || null,
      grade_name: aygContext?.grade_name || null,
      academic_year_name:
        aygContext?.academic_year_name || app.academic_years?.academic_year_name || null,
      diagnostic_hint: diagnosticHint,
      fee_structures: exactMatches.map((fs) => mapStructure(fs, true)),
      all_published_fee_structures: allMapped,
      installment_plans: installmentPlans.map((ip) => ({
        installment_plan_id: ip.installment_plan_id,
        academic_year_id: ip.academic_year_id,
        plan_name: ip.plan_name,
        status: ip.status,
        terms: ip.installment_plan_terms.map((t) => ({
          installment_term_id: t.installment_term_id,
          term_number: t.term_number,
          term_name: t.term_name,
          percentage: Number(t.percentage),
          due_date: t.due_date.toISOString().split('T')[0],
        })),
      })),
    };
  }

  /**
   * Admin Action: Explicitly assign a published Finance Fee Structure & Installment Plan
   * to the student's provisional enrollment (retaining the exact enrollment_id).
   */
  static async assignFeeStructureByAdmin(
    applicationId: string,
    actorId: string | null,
    input: { fee_structure_id: string; installment_plan_id?: string },
    orgId?: string,
  ) {
    const app = await AdmissionRepository.findById(applicationId, orgId);
    if (!app) throw new ApplicationNotFoundError(applicationId);

    if (!app.admission_decisions || app.admission_decisions.decision_status !== 'approved') {
      throw new ApplicationValidationError(
        'Application must be approved before assigning a Finance fee structure.',
      );
    }

    const validatedStructure = await this.validatePublishedFeeStructureForApplication(
      app,
      input.fee_structure_id,
    );

    const [, precomputedQ1Breakdown] = await Promise.all([
      AdmissionOnboardingWorkflowService.saveFeeStructureSelection(
        applicationId,
        actorId,
        {
          fee_structure_id: input.fee_structure_id,
          installment_plan_id: input.installment_plan_id,
        },
        app,
      ),
      AdmissionOnboardingWorkflowService.calculateFirstQuarterFee(
        applicationId,
        app.org_id,
        actorId,
        false,
        {
          fee_structure_id: input.fee_structure_id,
          installment_plan_id: input.installment_plan_id,
          preloadedApp: app,
          preloadedFeeStructure: validatedStructure,
          skipSavedSelectionLookup: true,
        },
      ),
    ]);

    // Ensure provisional student & provisional enrollment exist (creates/retrieves atomically)
    const prov = await this.createProvisionalStudentAndEnrollment(
      applicationId,
      actorId,
      app.org_id,
      precomputedQ1Breakdown,
    );

    const alreadyAlignedAndAssigned =
      prov.assigned_fee_structure_id === input.fee_structure_id &&
      prov.enrollment?.academic_year_grade_id === validatedStructure.academic_year_grade_id;

    let assignmentResult: {
      student_fee_assignment_id: string;
      charges_count?: number;
      dues_count?: number;
      is_idempotent_replay?: boolean;
    } = {
      student_fee_assignment_id: prov.student_fee_assignment_id,
      charges_count: prov.charges_count,
      dues_count: prov.dues_count,
      is_idempotent_replay: prov.is_idempotent_replay,
    };

    if (!alreadyAlignedAndAssigned) {
      // If Admin explicitly picked a published fee structure for a different AYG while enrollment
      // is still provisional without an existing fee assignment, align the provisional enrollment
      // to the chosen fee structure's academic_year_grade_id so StudentLedgerService validates cleanly.
      const existingEnrollment = await prisma.student_enrollments.findUnique({
        where: { enrollment_id: prov.enrollment_id },
        select: { academic_year_grade_id: true, remarks: true },
      });
      if (
        existingEnrollment &&
        existingEnrollment.academic_year_grade_id !== validatedStructure.academic_year_grade_id &&
        (existingEnrollment.remarks || '').includes('[CONFIRMATION_STATUS:provisional]')
      ) {
        const existingAssignment = await prisma.student_fee_assignments.findFirst({
          where: { enrollment_id: prov.enrollment_id },
          select: { student_fee_assignment_id: true },
        });
        if (!existingAssignment) {
          await prisma.student_enrollments.update({
            where: { enrollment_id: prov.enrollment_id },
            data: {
              academic_year_grade_id: validatedStructure.academic_year_grade_id,
              updated_at: new Date(),
              updated_by: actorId || undefined,
            },
          });
        }
      }

      assignmentResult = await StudentLedgerService.assignFeeStructure(app.org_id, actorId, {
        studentId: prov.student.student_id,
        feeStructureId: input.fee_structure_id,
        enrollmentId: prov.enrollment_id,
        installmentPlanId: input.installment_plan_id,
        notes: `Admin Fee Assignment (${app.application_number})`,
      });
    }

    const finStatus = await this.getProvisionalFinanceAndPaymentStatus(
      prov.student.student_id,
      prov.enrollment_id,
      prov.first_term_due_ids,
    );

    return {
      success: true,
      student_id: prov.student.student_id,
      enrollment_id: prov.enrollment_id,
      confirmation_status: prov.confirmation_status,
      student_fee_assignment_id: assignmentResult.student_fee_assignment_id,
      charges_count: assignmentResult.charges_count,
      dues_count: assignmentResult.dues_count,
      is_idempotent_replay: Boolean(assignmentResult.is_idempotent_replay),
      finance_payment: finStatus,
    };
  }

  private static mergeConsentResponses(
    existing: OnboardingConsentResponseItem[],
    incoming: Array<{ consent_key: string; choice: ConsentChoice }>,
    actorId: string | null,
    nowIso: string,
    orgId?: string | null,
    studentId?: string | null,
  ): OnboardingConsentResponseItem[] {
    const map = new Map<string, OnboardingConsentResponseItem>();
    for (const item of existing) {
      map.set(item.consent_key, item);
    }
    const defMap = new Map(INSTITUTIONAL_CONSENT_DEFINITIONS.map((d) => [d.consent_key, d]));

    for (const inc of incoming) {
      const def = defMap.get(inc.consent_key);
      if (!def) continue;
      const prev = map.get(inc.consent_key);
      const unchanged =
        prev &&
        prev.version === def.version &&
        prev.choice === inc.choice &&
        prev.choice !== 'unanswered' &&
        Boolean(prev.responded_at);
      map.set(inc.consent_key, {
        consent_key: inc.consent_key,
        version: def.version,
        choice: inc.choice,
        content_snapshot: def.content,
        org_id: orgId ?? prev?.org_id ?? null,
        student_id: studentId ?? prev?.student_id ?? null,
        responded_at: inc.choice === 'unanswered' ? null : unchanged ? prev!.responded_at : nowIso,
        responded_by: inc.choice === 'unanswered' ? null : unchanged ? prev!.responded_by : actorId,
        created_at: prev?.created_at || nowIso,
      });
    }
    return Array.from(map.values());
  }
}
