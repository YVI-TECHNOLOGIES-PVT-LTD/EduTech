import crypto from 'crypto';
import { Prisma, admission_decision_status, notification_category } from '@prisma/client';
import prisma from '../../../lib/prismaClient';
import { AdmissionRepository } from '../repositories/admission.repository';
import {
  ApplicationForbiddenError,
  ApplicationNotFoundError,
  ApplicationValidationError,
} from '../errors/admission.errors';
import { logger } from '../../../utils/logger';

export type ScholarshipBenefitMode = 'percentage' | 'fixed_amount';
export type BenefitApprovalStatus = 'recommended' | 'approved' | 'rejected';

export interface ScholarshipAssessmentInput {
  scholarship_name?: string;
  scholarship_type?: string;
  scholarship_mode?: ScholarshipBenefitMode;
  scholarship_value?: number;
  scholarship_status?: BenefitApprovalStatus;
  concession_name?: string;
  concession_mode?: ScholarshipBenefitMode;
  concession_value?: number;
  concession_status?: BenefitApprovalStatus;
  remarks?: string;
}

export interface ScholarshipAssessmentState {
  version: number;
  scholarship_name: string | null;
  scholarship_type: string | null;
  scholarship_mode: ScholarshipBenefitMode;
  scholarship_value: number;
  scholarship_status: BenefitApprovalStatus;
  concession_name: string | null;
  concession_mode: ScholarshipBenefitMode;
  concession_value: number;
  concession_status: BenefitApprovalStatus;
  remarks: string | null;
  assessed_by: string | null;
  assessed_at: string;
}

export interface FirstQuarterFeeBreakdown {
  application_id: string;
  application_number: string;
  org_id: string;
  org_name: string | null;
  academic_year_id: string;
  academic_year_name: string | null;
  academic_year_grade_id: string;
  grade_name: string | null;
  fee_structure_id: string;
  fee_structure_name: string;
  installment_plan_id: string | null;
  installment_plan_name: string;
  term_name: string;
  q1_percentage: number;
  due_date: string | null;
  currency: 'INR';
  components: Array<{
    fee_component_id: string;
    component_name: string;
    component_code: string;
    annual_amount: number;
    q1_amount: number;
    is_mandatory: boolean;
  }>;
  original_q1_fee: number;
  approved_scholarship_amount: number;
  approved_concession_amount: number;
  final_q1_payable: number;
  scholarship_assessment: ScholarshipAssessmentState | null;
}

export interface MockPaymentState {
  mock_payment_reference: string;
  is_demo: true;
  label: 'DEMO / MOCK PAYMENT';
  gateway_name: 'MOCK_PAYMENT_GATEWAY';
  amount: number;
  currency: 'INR';
  status: 'pending' | 'paid_unverified' | 'verified' | 'failed' | 'cancelled';
  payment_method: string | null;
  outcome: 'successful' | 'failed' | 'cancelled' | null;
  created_at: string;
  expires_at: string | null;
  paid_at: string | null;
  verified_at: string | null;
  verified_by: string | null;
  failure_reason: string | null;
  attempt_count: number;
}

export interface OfferWorkflowState {
  offer_number: string;
  version: number;
  template_id: string;
  delivery_status: 'generated' | 'sent';
  parent_response: 'pending' | 'accepted' | 'declined';
  issued_at: string;
  issued_by: string | null;
  sent_at: string | null;
  sent_by: string | null;
  responded_at: string | null;
  responded_by: string | null;
  response_remarks: string | null;
  offer_expiry_date: string | null;
  conditions: string | null;
  fee_breakdown: FirstQuarterFeeBreakdown;
  mock_payment: MockPaymentState;
}

export interface OnboardingWorkflowState {
  onboarding_activated: boolean;
  student_id: string | null;
  admission_no: string | null;
  parent_id: string | null;
  enrollment_id: string | null;
  activated_at: string | null;
  activated_by: string | null;
  portal_routes: string[];
}

export interface CashPaymentRequestState {
  request_reference: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  amount: number;
  currency: 'INR';
  student_id: string;
  student_name: string;
  application_number: string;
  enrollment_id: string;
  due_ids: string[];
  fee_description: string;
  instructions: string;
  requested_at: string;
  requested_by: string | null;
  confirmed_at?: string | null;
  confirmed_by?: string | null;
  transaction_reference?: string | null;
}

export interface SelectedFeeStructureState {
  fee_structure_id: string;
  installment_plan_id: string | null;
  selected_at: string;
  selected_by: string | null;
}

const ENTITY_OFFER = 'admission_offer';
const ENTITY_MOCK_PAYMENT = 'admission_mock_payment';
const ENTITY_ONBOARDING = 'admission_onboarding';
const ENTITY_CASH_REQUEST = 'admission_cash_request';
const ENTITY_FEE_SELECTION = 'admission_fee_selection';
const TYPE_SCHOLARSHIP = 'ADMISSION_SCHOLARSHIP_ASSESSMENT';
const TYPE_OFFER = 'ADMISSION_OFFER_STATE';
const TYPE_MOCK_PAYMENT = 'ADMISSION_MOCK_PAYMENT_STATE';
const TYPE_ONBOARDING = 'ADMISSION_ONBOARDING_ACTIVATED';
const TYPE_CASH_REQUEST = 'ADMISSION_Q1_CASH_REQUEST';
const TYPE_FEE_SELECTION = 'ADMISSION_FEE_STRUCTURE_SELECTED';

function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function isValidUuid(val?: string | null): val is string {
  return (
    typeof val === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)
  );
}

export class AdmissionOnboardingWorkflowService {
  private static async resolveRecipientUserId(app: any, actorId?: string | null): Promise<string> {
    const candidates = [
      app?.leads?.parents?.user_id,
      app?.created_by,
      app?.leads?.created_by,
      actorId,
    ].filter((id) => isValidUuid(id));

    if (candidates.length > 0) {
      return candidates[0] as string;
    }

    const fallbackUser = await prisma.users.findFirst({
      where: { org_id: app.org_id, status: 'active' },
      select: { user_id: true },
      orderBy: { created_at: 'asc' },
    });
    if (!fallbackUser) {
      throw new ApplicationValidationError(
        'No active user found in organization to anchor workflow notification',
      );
    }
    return fallbackUser.user_id;
  }

  private static async getLatestMetadata<T>(
    applicationId: string,
    entityType: string,
    type: string,
  ): Promise<T | null> {
    const row = await prisma.notifications.findFirst({
      where: {
        entity_type: entityType,
        entity_id: applicationId,
        type,
      },
      orderBy: { created_at: 'desc' },
    });
    return (row?.metadata as unknown as T) || null;
  }

  private static async saveWorkflowEvent(params: {
    app: any;
    actorId?: string | null;
    entityType: string;
    type: string;
    title: string;
    message: string;
    metadata: Record<string, any>;
    actionUrl?: string;
    recipientUserId?: string;
  }) {
    const recipient =
      params.recipientUserId && isValidUuid(params.recipientUserId)
        ? params.recipientUserId
        : await this.resolveRecipientUserId(params.app, params.actorId);

    return prisma.notifications.create({
      data: {
        org_id: params.app.org_id,
        recipient_user_id: recipient,
        category: notification_category.ADMISSION,
        type: params.type,
        title: params.title,
        message: params.message,
        entity_type: params.entityType,
        entity_id: params.app.application_id,
        action_url: params.actionUrl || '/app/admissions/status',
        metadata: params.metadata as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * Persist Admin's explicit published Fee Structure & Installment Plan selection on the application
   * so offer generation, offer backfill, and provisional onboarding retain it across AY boundaries.
   */
  static async saveFeeStructureSelection(
    applicationId: string,
    actorId: string | null,
    input: { fee_structure_id: string; installment_plan_id?: string | null },
    existingApp?: any,
  ): Promise<SelectedFeeStructureState | null> {
    if (!input.fee_structure_id) return null;
    if (typeof (prisma.notifications as any)?.create !== 'function') return null;

    const app = existingApp || (await AdmissionRepository.findById(applicationId));
    if (!app) return null;

    const state: SelectedFeeStructureState = {
      fee_structure_id: input.fee_structure_id,
      installment_plan_id: input.installment_plan_id || null,
      selected_at: new Date().toISOString(),
      selected_by: actorId,
    };

    await this.saveWorkflowEvent({
      app,
      actorId,
      entityType: ENTITY_FEE_SELECTION,
      type: TYPE_FEE_SELECTION,
      title: 'Admission Fee Structure Selected',
      message: `Admin selected published fee structure (${input.fee_structure_id}) for ${app.application_number || applicationId}.`,
      metadata: state,
    });

    return state;
  }

  static async getSavedFeeStructureSelection(
    applicationId: string,
  ): Promise<SelectedFeeStructureState | null> {
    if (typeof (prisma.notifications as any)?.findFirst !== 'function') return null;
    try {
      const saved = await this.getLatestMetadata<SelectedFeeStructureState>(
        applicationId,
        ENTITY_FEE_SELECTION,
        TYPE_FEE_SELECTION,
      );
      return saved?.fee_structure_id ? saved : null;
    } catch {
      return null;
    }
  }

  /**
   * Step 3: Scholarship & Concession Assessment (approved-only applies to Q1 payable).
   */
  static async assessScholarship(
    applicationId: string,
    actorId: string | null,
    input: ScholarshipAssessmentInput,
    orgId?: string,
    internalOptions?: { preloadedApp?: any; skipDecisionSync?: boolean },
  ): Promise<ScholarshipAssessmentState> {
    const app =
      internalOptions?.preloadedApp || (await AdmissionRepository.findById(applicationId, orgId));
    if (!app) throw new ApplicationNotFoundError(applicationId);

    if (
      !app.admission_decisions ||
      app.admission_decisions.decision_status !== admission_decision_status.approved
    ) {
      throw new ApplicationValidationError(
        'Application must be approved before assessing scholarships or concessions',
      );
    }

    const existing = await this.getLatestMetadata<ScholarshipAssessmentState>(
      applicationId,
      ENTITY_OFFER,
      TYPE_SCHOLARSHIP,
    );

    const scholarshipMode: ScholarshipBenefitMode =
      input.scholarship_mode || existing?.scholarship_mode || 'percentage';
    const scholarshipValue = Number(input.scholarship_value ?? existing?.scholarship_value ?? 0);
    const scholarshipStatus: BenefitApprovalStatus =
      input.scholarship_status || existing?.scholarship_status || 'recommended';

    const concessionMode: ScholarshipBenefitMode =
      input.concession_mode || existing?.concession_mode || 'fixed_amount';
    const concessionValue = Number(input.concession_value ?? existing?.concession_value ?? 0);
    const concessionStatus: BenefitApprovalStatus =
      input.concession_status || existing?.concession_status || 'recommended';

    if (scholarshipValue < 0 || concessionValue < 0) {
      throw new ApplicationValidationError(
        'Scholarship and concession values must be non-negative',
      );
    }
    if (scholarshipMode === 'percentage' && scholarshipValue > 100) {
      throw new ApplicationValidationError('Scholarship percentage cannot exceed 100%');
    }
    if (concessionMode === 'percentage' && concessionValue > 100) {
      throw new ApplicationValidationError('Concession percentage cannot exceed 100%');
    }

    const state: ScholarshipAssessmentState = {
      version: (existing?.version || 0) + 1,
      scholarship_name: input.scholarship_name ?? existing?.scholarship_name ?? null,
      scholarship_type: input.scholarship_type ?? existing?.scholarship_type ?? null,
      scholarship_mode: scholarshipMode,
      scholarship_value: roundMoney(scholarshipValue),
      scholarship_status: scholarshipStatus,
      concession_name: input.concession_name ?? existing?.concession_name ?? null,
      concession_mode: concessionMode,
      concession_value: roundMoney(concessionValue),
      concession_status: concessionStatus,
      remarks: input.remarks ?? existing?.remarks ?? null,
      assessed_by: actorId,
      assessed_at: new Date().toISOString(),
    };

    // Sync approved percentage to admission_decisions.scholarship_percentage for backward compatibility
    const effectiveApprovedPct =
      state.scholarship_status === 'approved' && state.scholarship_mode === 'percentage'
        ? state.scholarship_value
        : 0;

    const currentPct =
      app.admission_decisions.scholarship_percentage !== null &&
      app.admission_decisions.scholarship_percentage !== undefined
        ? Number(app.admission_decisions.scholarship_percentage)
        : null;

    if (!internalOptions?.skipDecisionSync || currentPct !== effectiveApprovedPct) {
      await prisma.admission_decisions.update({
        where: { application_id: applicationId },
        data: {
          scholarship_percentage: effectiveApprovedPct,
          updated_at: new Date(),
          updated_by: isValidUuid(actorId) ? actorId : undefined,
        },
      });
    }

    await this.saveWorkflowEvent({
      app,
      actorId,
      entityType: ENTITY_OFFER,
      type: TYPE_SCHOLARSHIP,
      title: 'Scholarship & Concession Assessment Updated',
      message: `Scholarship (${state.scholarship_status}) and Concession (${state.concession_status}) assessed for ${app.application_number}.`,
      metadata: state,
    });

    return state;
  }

  /**
   * Step 4: Authoritative First-Quarter Fee Calculation from Finance Fee Structures & Installment Plans.
   * Distinct from admission_fee_payments (Stage-1 application fee).
   */
  static async calculateFirstQuarterFee(
    applicationId: string,
    orgId?: string,
    userId?: string | null,
    isParentOnly?: boolean,
    options?: {
      fee_structure_id?: string;
      installment_plan_id?: string;
      preloadedApp?: any;
      preloadedFeeStructure?: any;
      preloadedAssessment?: ScholarshipAssessmentState | null;
      skipSavedSelectionLookup?: boolean;
    },
  ): Promise<FirstQuarterFeeBreakdown> {
    const app =
      options?.preloadedApp ||
      (await AdmissionRepository.findById(
        applicationId,
        orgId,
        isParentOnly ? userId || undefined : undefined,
      ));
    if (!app) throw new ApplicationNotFoundError(applicationId);

    const { StudentOnboardingWorkflowService } =
      await import('./student-onboarding-workflow.service');
    let aygContext: {
      academic_year_id: string;
      grade_id: string;
      academic_year_grade_id: string;
      grade_name: string | null;
      academic_year_name: string | null;
    } | null = null;
    if (!options?.preloadedFeeStructure) {
      try {
        aygContext =
          await StudentOnboardingWorkflowService.resolveApplicationAcademicYearGradeContext(app);
      } catch {
        aygContext = null;
      }
    }

    let resolvedFeeStructureId = options?.fee_structure_id;
    let resolvedInstallmentPlanId = options?.installment_plan_id;

    if (!resolvedFeeStructureId && !options?.skipSavedSelectionLookup) {
      const savedSelection = await this.getSavedFeeStructureSelection(applicationId);
      if (savedSelection?.fee_structure_id) {
        resolvedFeeStructureId = savedSelection.fee_structure_id;
        if (!resolvedInstallmentPlanId && savedSelection.installment_plan_id) {
          resolvedInstallmentPlanId = savedSelection.installment_plan_id;
        }
      } else {
        const provisionalEnrollmentId = app.students?.student_enrollments?.[0]?.enrollment_id;
        if (
          provisionalEnrollmentId &&
          typeof (prisma as any).student_fee_assignments?.findFirst === 'function'
        ) {
          const activeAssignment = await prisma.student_fee_assignments.findFirst({
            where: {
              enrollment_id: provisionalEnrollmentId,
              status: 'active',
              student_enrollments: {
                students: { org_id: app.org_id },
              },
            },
            orderBy: { assigned_at: 'desc' },
            select: { fee_structure_id: true, installment_plan_id: true },
          });
          if (activeAssignment?.fee_structure_id) {
            resolvedFeeStructureId = activeAssignment.fee_structure_id;
            if (!resolvedInstallmentPlanId && activeAssignment.installment_plan_id) {
              resolvedInstallmentPlanId = activeAssignment.installment_plan_id;
            }
          }
        }
      }
    }

    const feeStructure =
      options?.preloadedFeeStructure ||
      (resolvedFeeStructureId
        ? await prisma.fee_structures.findFirst({
            where: {
              fee_structure_id: resolvedFeeStructureId,
              status: 'published',
              academic_year_grades: {
                academic_years: { org_id: app.org_id },
              },
            },
            include: {
              fee_components: {
                orderBy: { display_order: 'asc' },
              },
              academic_year_grades: {
                include: { grades: true, academic_years: true },
              },
            },
          })
        : aygContext
          ? await prisma.fee_structures.findFirst({
              where: {
                status: 'published',
                academic_year_grades: {
                  academic_years: {
                    org_id: app.org_id,
                    academic_year_id: aygContext.academic_year_id,
                  },
                  grade_id: aygContext.grade_id,
                },
              },
              include: {
                fee_components: {
                  orderBy: { display_order: 'asc' },
                },
                academic_year_grades: {
                  include: { grades: true, academic_years: true },
                },
              },
            })
          : null);

    if (!feeStructure || feeStructure.fee_components.length === 0) {
      const gradeLabel =
        aygContext?.grade_name ||
        app.leads?.academic_year_grades?.grades?.grade_name ||
        'this Grade';
      const ayLabel =
        aygContext?.academic_year_name ||
        app.academic_years?.academic_year_name ||
        app.academic_year_id;
      throw new ApplicationValidationError(
        `Published Fee Structure with components is missing for ${gradeLabel} (${ayLabel}). Configure and publish a Fee Structure before generating an offer.`,
      );
    }

    const resolvedAygId = feeStructure.academic_year_grade_id;
    const resolvedAyId =
      feeStructure.academic_year_grades?.academic_year_id ||
      aygContext?.academic_year_id ||
      app.academic_year_id;
    const resolvedAyName =
      feeStructure.academic_year_grades?.academic_years?.academic_year_name ||
      aygContext?.academic_year_name ||
      app.academic_years?.academic_year_name ||
      null;
    const resolvedGradeName =
      feeStructure.academic_year_grades?.grades?.grade_name || aygContext?.grade_name || null;

    const installmentPlan = resolvedInstallmentPlanId
      ? await prisma.installment_plans.findFirst({
          where: {
            installment_plan_id: resolvedInstallmentPlanId,
            org_id: app.org_id,
            status: 'published',
          },
          include: {
            installment_plan_terms: {
              orderBy: { term_number: 'asc' },
            },
          },
        })
      : await prisma.installment_plans.findFirst({
          where: {
            org_id: app.org_id,
            academic_year_id: resolvedAyId,
            status: 'published',
          },
          include: {
            installment_plan_terms: {
              orderBy: { term_number: 'asc' },
            },
          },
          orderBy: { created_at: 'desc' },
        });

    const firstTerm = installmentPlan?.installment_plan_terms?.[0] || null;
    const q1Percentage = firstTerm ? Number(firstTerm.percentage) : 25;
    if (q1Percentage <= 0 || q1Percentage > 100) {
      throw new ApplicationValidationError(
        `Invalid First-Quarter installment percentage (${q1Percentage}%) configured on installment plan.`,
      );
    }

    const components: FirstQuarterFeeBreakdown['components'] = (
      feeStructure.fee_components || []
    ).map((comp: any) => {
      const annual = Number(comp.amount);
      const q1 = comp.is_mandatory ? roundMoney((annual * q1Percentage) / 100) : 0;
      return {
        fee_component_id: comp.fee_component_id,
        component_name: comp.component_name,
        component_code: comp.component_code,
        annual_amount: roundMoney(annual),
        q1_amount: q1,
        is_mandatory: comp.is_mandatory,
      };
    });

    const originalQ1Fee = roundMoney(
      components.reduce((sum, c) => sum + (c.is_mandatory ? c.q1_amount : 0), 0),
    );

    if (originalQ1Fee <= 0) {
      throw new ApplicationValidationError(
        `Fee Structure "${feeStructure.name}" has zero mandatory fee amount for Q1 calculation.`,
      );
    }

    // Retrieve scholarship & concession assessment
    let assessment: ScholarshipAssessmentState | null =
      options?.preloadedAssessment !== undefined
        ? options.preloadedAssessment
        : await this.getLatestMetadata<ScholarshipAssessmentState>(
            applicationId,
            ENTITY_OFFER,
            TYPE_SCHOLARSHIP,
          );

    // Fallback to admission_decisions.scholarship_percentage if no explicit assessment record exists yet
    if (
      !assessment &&
      app.admission_decisions?.scholarship_percentage &&
      Number(app.admission_decisions.scholarship_percentage) > 0
    ) {
      assessment = {
        version: 1,
        scholarship_name: 'Merit Scholarship',
        scholarship_type: 'merit',
        scholarship_mode: 'percentage',
        scholarship_value: Number(app.admission_decisions.scholarship_percentage),
        scholarship_status: 'approved',
        concession_name: null,
        concession_mode: 'fixed_amount',
        concession_value: 0,
        concession_status: 'rejected',
        remarks: app.admission_decisions.remarks || null,
        assessed_by: app.admission_decisions.decided_by || null,
        assessed_at: app.admission_decisions.updated_at.toISOString(),
      };
    }

    let approvedScholarshipAmount = 0;
    if (
      assessment &&
      assessment.scholarship_status === 'approved' &&
      assessment.scholarship_value > 0
    ) {
      approvedScholarshipAmount =
        assessment.scholarship_mode === 'percentage'
          ? roundMoney((originalQ1Fee * assessment.scholarship_value) / 100)
          : roundMoney(assessment.scholarship_value);
    }
    approvedScholarshipAmount = Math.min(originalQ1Fee, approvedScholarshipAmount);

    const afterScholarship = roundMoney(Math.max(0, originalQ1Fee - approvedScholarshipAmount));

    let approvedConcessionAmount = 0;
    if (
      assessment &&
      assessment.concession_status === 'approved' &&
      assessment.concession_value > 0
    ) {
      approvedConcessionAmount =
        assessment.concession_mode === 'percentage'
          ? roundMoney((afterScholarship * assessment.concession_value) / 100)
          : roundMoney(assessment.concession_value);
    }
    approvedConcessionAmount = Math.min(afterScholarship, approvedConcessionAmount);

    const finalQ1Payable = roundMoney(Math.max(0, afterScholarship - approvedConcessionAmount));

    return {
      application_id: app.application_id,
      application_number:
        app.application_number || `APP-${app.application_id.slice(0, 8).toUpperCase()}`,
      org_id: app.org_id,
      org_name: app.organizations?.org_name || null,
      academic_year_id: resolvedAyId,
      academic_year_name: resolvedAyName,
      academic_year_grade_id: resolvedAygId,
      grade_name: resolvedGradeName,
      fee_structure_id: feeStructure.fee_structure_id,
      fee_structure_name: feeStructure.name,
      installment_plan_id: installmentPlan?.installment_plan_id || null,
      installment_plan_name:
        installmentPlan?.plan_name || 'Standard Quarterly Schedule (Default 25%)',
      term_name: firstTerm?.term_name || 'Quarter 1 (Q1)',
      q1_percentage: q1Percentage,
      due_date: firstTerm?.due_date ? firstTerm.due_date.toISOString().split('T')[0] : null,
      currency: 'INR',
      components,
      original_q1_fee: originalQ1Fee,
      approved_scholarship_amount: approvedScholarshipAmount,
      approved_concession_amount: approvedConcessionAmount,
      final_q1_payable: finalQ1Payable,
      scholarship_assessment: assessment,
    };
  }

  /**
   * Step 5 & 6: Generate Offer Letter + Authoritative Mock Payment Request.
   * Prevents duplicate active offers on repeated clicks.
   */
  private static async assertDocumentsSubmittedForOffer(applicationId: string, orgId: string) {
    const [uploadedDocs, mandatoryDocTypes] = await Promise.all([
      prisma.admission_documents.findMany({
        where: { application_id: applicationId },
        select: { document_id: true, document_type_id: true, verify_status: true },
      }),
      prisma.document_types.findMany({
        where: { org_id: orgId, is_mandatory: true, is_active: true },
        select: { document_type_id: true, document_name: true },
      }),
    ]);

    if (uploadedDocs.length === 0) {
      throw new ApplicationValidationError(
        'Cannot generate or send offer letter: applicant documents have not been submitted.',
      );
    }

    const uploadedTypeIds = new Set(uploadedDocs.map((d) => d.document_type_id));
    const missingMandatory = mandatoryDocTypes.filter(
      (dt) => !uploadedTypeIds.has(dt.document_type_id),
    );
    if (missingMandatory.length > 0) {
      throw new ApplicationValidationError(
        `Cannot generate or send offer letter: mandatory documents not submitted (${missingMandatory.map((m) => m.document_name).join(', ')}).`,
      );
    }

    const blockedDocs = uploadedDocs.filter(
      (d) => d.verify_status === 'rejected' || d.verify_status === 'resubmission_requested',
    );
    if (blockedDocs.length > 0) {
      throw new ApplicationValidationError(
        'Cannot generate or send offer letter: one or more submitted documents were rejected or require resubmission.',
      );
    }
  }

  static async generateOfferAndMockPayment(
    applicationId: string,
    actorId: string | null,
    input: {
      template_id?: string;
      expiry_days?: number;
      offer_expiry_date?: string;
      conditions?: string;
      force_reissue?: boolean;
      fee_structure_id?: string;
      installment_plan_id?: string;
      auto_send_to_parent?: boolean;
      preloadedApp?: any;
      preloadedFeeStructure?: any;
      preloadedAssessment?: ScholarshipAssessmentState | null;
      skipDocumentGate?: boolean;
      skipSelectionSave?: boolean;
    },
    orgId?: string,
  ): Promise<OfferWorkflowState> {
    const app = input.preloadedApp || (await AdmissionRepository.findById(applicationId, orgId));
    if (!app) throw new ApplicationNotFoundError(applicationId);

    if (
      !app.admission_decisions ||
      app.admission_decisions.decision_status !== admission_decision_status.approved
    ) {
      throw new ApplicationValidationError(
        'Offer letter can only be generated after the admission decision is approved',
      );
    }

    if (!input.skipDocumentGate) {
      await this.assertDocumentsSubmittedForOffer(applicationId, app.org_id);
    }

    if (input.fee_structure_id && !input.skipSelectionSave) {
      await this.saveFeeStructureSelection(
        applicationId,
        actorId,
        {
          fee_structure_id: input.fee_structure_id,
          installment_plan_id: input.installment_plan_id,
        },
        app,
      );
    }

    const [existingOffer, feeBreakdown] = await Promise.all([
      this.getLatestMetadata<OfferWorkflowState>(applicationId, ENTITY_OFFER, TYPE_OFFER),
      this.calculateFirstQuarterFee(applicationId, orgId, null, false, {
        fee_structure_id: input.fee_structure_id,
        installment_plan_id: input.installment_plan_id,
        preloadedApp: app,
        preloadedFeeStructure: input.preloadedFeeStructure,
        preloadedAssessment: input.preloadedAssessment,
        skipSavedSelectionLookup: Boolean(input.skipSelectionSave && input.fee_structure_id),
      }),
    ]);

    // Prevent duplicate active offer unless force_reissue or previous was declined/expired or fee changed
    if (existingOffer && !input.force_reissue && existingOffer.parent_response !== 'declined') {
      const isExpired =
        existingOffer.offer_expiry_date && new Date(existingOffer.offer_expiry_date) < new Date();
      const samePayable =
        existingOffer.fee_breakdown?.final_q1_payable === feeBreakdown.final_q1_payable;
      const sameStructure =
        existingOffer.fee_breakdown?.fee_structure_id === feeBreakdown.fee_structure_id;
      if (!isExpired && samePayable && sameStructure) {
        return existingOffer;
      }
    }

    const version = (existingOffer?.version || 0) + 1;
    const expiryDate = input.offer_expiry_date
      ? new Date(input.offer_expiry_date)
      : new Date(Date.now() + (input.expiry_days || 14) * 86400000);
    const expiryIso = expiryDate.toISOString();

    const existingExpiryMs = app.admission_decisions?.offer_expiry_date
      ? new Date(app.admission_decisions.offer_expiry_date).getTime()
      : null;
    if (!existingExpiryMs || Math.abs(existingExpiryMs - expiryDate.getTime()) > 60000) {
      await prisma.admission_decisions.update({
        where: { application_id: applicationId },
        data: {
          offer_expiry_date: expiryDate,
          updated_at: new Date(),
          updated_by: isValidUuid(actorId) ? actorId : undefined,
        },
      });
    }

    const appShort = (app.application_number || app.application_id.slice(0, 8))
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(-8);
    const offerNumber = `OFF-${new Date().getFullYear()}-${appShort}-V${version}`;
    const mockRef = `MOCK-Q1-${appShort}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();

    const mockPayment: MockPaymentState = {
      mock_payment_reference: mockRef,
      is_demo: true,
      label: 'DEMO / MOCK PAYMENT',
      gateway_name: 'MOCK_PAYMENT_GATEWAY',
      amount: feeBreakdown.final_q1_payable,
      currency: 'INR',
      status: feeBreakdown.final_q1_payable === 0 ? 'verified' : 'pending',
      payment_method: feeBreakdown.final_q1_payable === 0 ? 'zero_fee_waiver' : null,
      outcome: feeBreakdown.final_q1_payable === 0 ? 'successful' : null,
      created_at: nowIso,
      expires_at: expiryIso,
      paid_at: feeBreakdown.final_q1_payable === 0 ? nowIso : null,
      verified_at: feeBreakdown.final_q1_payable === 0 ? nowIso : null,
      verified_by: feeBreakdown.final_q1_payable === 0 ? 'SYSTEM_ZERO_FEE_POLICY' : null,
      failure_reason: null,
      attempt_count: 0,
    };

    const offerState: OfferWorkflowState = {
      offer_number: offerNumber,
      version,
      template_id: input.template_id || 'Standard_Offer_2026',
      delivery_status: input.auto_send_to_parent ? 'sent' : 'generated',
      parent_response: 'pending',
      issued_at: nowIso,
      issued_by: actorId,
      sent_at: input.auto_send_to_parent ? nowIso : null,
      sent_by: input.auto_send_to_parent ? actorId : null,
      responded_at: null,
      responded_by: null,
      response_remarks: null,
      offer_expiry_date: expiryIso,
      conditions:
        input.conditions ||
        'Subject to verification of original documents and settlement of First-Quarter tuition fee.',
      fee_breakdown: feeBreakdown,
      mock_payment: mockPayment,
    };

    await Promise.all([
      this.saveWorkflowEvent({
        app,
        actorId,
        entityType: ENTITY_OFFER,
        type: TYPE_OFFER,
        title: input.auto_send_to_parent
          ? `Admission Offer & Q1 Payment Link Sent (${offerNumber})`
          : `Offer Letter Generated (${offerNumber})`,
        message: input.auto_send_to_parent
          ? `Your admission offer (${offerNumber}) is ready. Review Q1 fee (INR ${feeBreakdown.final_q1_payable}) and accept to proceed to DEMO / MOCK PAYMENT.`
          : `Offer ${offerNumber} generated for ${feeBreakdown.grade_name || 'Grade'}. Net Q1 Payable: INR ${feeBreakdown.final_q1_payable}.`,
        metadata: offerState,
      }),
      this.saveWorkflowEvent({
        app,
        actorId,
        entityType: ENTITY_MOCK_PAYMENT,
        type: TYPE_MOCK_PAYMENT,
        title: `Mock Q1 Payment Request Created (${mockRef})`,
        message: `DEMO / MOCK PAYMENT request ${mockRef} created for INR ${feeBreakdown.final_q1_payable}.`,
        metadata: mockPayment,
      }),
    ]);

    return offerState;
  }

  /**
   * Step 6b: Deliver Offer Letter & Mock Payment Link to Parent.
   */
  static async sendOfferToParent(
    applicationId: string,
    actorId: string | null,
    orgId?: string,
  ): Promise<OfferWorkflowState> {
    const app = await AdmissionRepository.findById(applicationId, orgId);
    if (!app) throw new ApplicationNotFoundError(applicationId);

    await this.assertDocumentsSubmittedForOffer(applicationId, app.org_id);

    const existingOffer = await this.getLatestMetadata<OfferWorkflowState>(
      applicationId,
      ENTITY_OFFER,
      TYPE_OFFER,
    );
    if (!existingOffer) {
      throw new ApplicationValidationError(
        'Generate the Offer Letter and Mock Payment Request before sending to parent',
      );
    }

    const updatedOffer: OfferWorkflowState = {
      ...existingOffer,
      delivery_status: 'sent',
      sent_at: existingOffer.sent_at || new Date().toISOString(),
      sent_by: actorId,
    };

    await this.saveWorkflowEvent({
      app,
      actorId,
      entityType: ENTITY_OFFER,
      type: TYPE_OFFER,
      title: `Admission Offer & Q1 Payment Link Sent (${updatedOffer.offer_number})`,
      message: `Your admission offer (${updatedOffer.offer_number}) is ready. Review Q1 fee (INR ${updatedOffer.fee_breakdown.final_q1_payable}) and accept to proceed to DEMO / MOCK PAYMENT.`,
      metadata: updatedOffer,
      actionUrl: `/app/admissions/status`,
    });

    return updatedOffer;
  }

  /**
   * Step 7: Parent Accepts or Declines Offer.
   * MANDATORY RULE: Accepting the offer MUST NOT register or enroll the student!
   */
  static async respondToOffer(
    applicationId: string,
    actorId: string | null,
    response: 'accepted' | 'declined',
    remarks?: string,
    orgId?: string,
    isParentOnly?: boolean,
  ): Promise<OfferWorkflowState> {
    const app = await AdmissionRepository.findById(
      applicationId,
      orgId,
      isParentOnly ? actorId || undefined : undefined,
    );
    if (!app) throw new ApplicationNotFoundError(applicationId);

    const existingOffer = await this.getLatestMetadata<OfferWorkflowState>(
      applicationId,
      ENTITY_OFFER,
      TYPE_OFFER,
    );
    if (!existingOffer) {
      throw new ApplicationValidationError('No active offer letter found for this application');
    }

    if (
      response === 'accepted' &&
      existingOffer.offer_expiry_date &&
      new Date(existingOffer.offer_expiry_date) < new Date()
    ) {
      throw new ApplicationValidationError(
        'Cannot accept offer. The offer letter validity has expired.',
      );
    }

    if (existingOffer.parent_response === response) {
      return existingOffer;
    }

    const updatedOffer: OfferWorkflowState = {
      ...existingOffer,
      parent_response: response,
      responded_at: new Date().toISOString(),
      responded_by: actorId,
      response_remarks: remarks || null,
    };

    await this.saveWorkflowEvent({
      app,
      actorId,
      entityType: ENTITY_OFFER,
      type: TYPE_OFFER,
      title: response === 'accepted' ? 'Offer Accepted by Parent' : 'Offer Declined by Parent',
      message:
        response === 'accepted'
          ? `Parent accepted offer ${updatedOffer.offer_number}. Provisional enrollment & Finance Q1 dues created; proceed to Razorpay payment (INR ${updatedOffer.fee_breakdown.final_q1_payable}).`
          : `Parent declined offer ${updatedOffer.offer_number}.`,
      metadata: updatedOffer,
    });

    if (response === 'accepted') {
      const { StudentOnboardingWorkflowService } =
        await import('./student-onboarding-workflow.service');
      await StudentOnboardingWorkflowService.createProvisionalStudentAndEnrollment(
        applicationId,
        actorId,
        app.org_id,
        updatedOffer.fee_breakdown,
      );
    }

    return updatedOffer;
  }

  /**
   * Step 8 & 9: Simulate Mock First-Quarter Payment ('successful' | 'failed' | 'cancelled') & Backend Verify.
   * Strict DEMO / MOCK PAYMENT only — never calls Razorpay/Stripe/PayU.
   */
  static async simulateMockPayment(
    applicationId: string,
    actorId: string | null,
    input: {
      outcome: 'successful' | 'failed' | 'cancelled';
      mock_payment_reference?: string;
      payment_method?: string;
    },
    orgId?: string,
    isParentOnly?: boolean,
  ): Promise<{
    offer: OfferWorkflowState;
    mock_payment: MockPaymentState;
    verified: boolean;
    registration_unlocked: boolean;
    student_registered?: boolean;
    onboarding_status?: string;
    student?: { student_id: string; admission_no: string; status: string } | null;
  }> {
    const app = await AdmissionRepository.findById(
      applicationId,
      orgId,
      isParentOnly ? actorId || undefined : undefined,
    );
    if (!app) throw new ApplicationNotFoundError(applicationId);

    const offer = await this.getLatestMetadata<OfferWorkflowState>(
      applicationId,
      ENTITY_OFFER,
      TYPE_OFFER,
    );
    if (!offer) {
      throw new ApplicationValidationError('No active offer found for this application');
    }

    if (offer.parent_response !== 'accepted') {
      throw new ApplicationValidationError(
        'Parent must accept the admission offer before initiating First-Quarter mock payment',
      );
    }

    if (offer.offer_expiry_date && new Date(offer.offer_expiry_date) < new Date()) {
      throw new ApplicationValidationError('Offer validity has expired. Request a reissued offer.');
    }

    const latestPayment =
      (await this.getLatestMetadata<MockPaymentState>(
        applicationId,
        ENTITY_MOCK_PAYMENT,
        TYPE_MOCK_PAYMENT,
      )) || offer.mock_payment;

    if (
      input.mock_payment_reference &&
      input.mock_payment_reference !== latestPayment.mock_payment_reference
    ) {
      throw new ApplicationValidationError('Mock payment reference mismatch');
    }

    // Idempotency: already verified -> return without duplicate processing
    if (latestPayment.status === 'verified') {
      return {
        offer: { ...offer, mock_payment: latestPayment },
        mock_payment: latestPayment,
        verified: true,
        registration_unlocked: true,
      };
    }

    const nowIso = new Date().toISOString();
    const attemptCount = (latestPayment.attempt_count || 0) + 1;
    let nextPayment: MockPaymentState;

    if (input.outcome === 'successful') {
      // Backend verification checks: amount matches authoritative final_q1_payable, offer accepted, not expired
      const authoritativeAmount = offer.fee_breakdown.final_q1_payable;
      if (latestPayment.amount !== authoritativeAmount) {
        throw new ApplicationValidationError(
          'Mock payment verification failed: payable amount mismatch with authoritative Q1 breakdown',
        );
      }

      nextPayment = {
        ...latestPayment,
        status: 'verified',
        outcome: 'successful',
        payment_method: input.payment_method || 'mock_upi',
        paid_at: nowIso,
        verified_at: nowIso,
        verified_by: 'SYSTEM_MOCK_VERIFIER',
        failure_reason: null,
        attempt_count: attemptCount,
      };
    } else if (input.outcome === 'failed') {
      nextPayment = {
        ...latestPayment,
        status: 'failed',
        outcome: 'failed',
        payment_method: input.payment_method || 'mock_upi',
        paid_at: null,
        verified_at: null,
        verified_by: null,
        failure_reason: 'Simulated mock payment failure (DEMO / MOCK PAYMENT)',
        attempt_count: attemptCount,
      };
    } else {
      nextPayment = {
        ...latestPayment,
        status: 'cancelled',
        outcome: 'cancelled',
        payment_method: input.payment_method || 'mock_upi',
        paid_at: null,
        verified_at: null,
        verified_by: null,
        failure_reason: 'Mock payment cancelled by user (DEMO / MOCK PAYMENT)',
        attempt_count: attemptCount,
      };
    }

    const updatedOffer: OfferWorkflowState = {
      ...offer,
      mock_payment: nextPayment,
    };

    await this.saveWorkflowEvent({
      app,
      actorId,
      entityType: ENTITY_MOCK_PAYMENT,
      type: TYPE_MOCK_PAYMENT,
      title:
        nextPayment.status === 'verified'
          ? `Mock Q1 Payment Verified (${nextPayment.mock_payment_reference})`
          : `Mock Q1 Payment ${nextPayment.status.toUpperCase()} (${nextPayment.mock_payment_reference})`,
      message:
        nextPayment.status === 'verified'
          ? `DEMO / MOCK PAYMENT of INR ${nextPayment.amount} verified by backend. Student registration is now unlocked.`
          : `DEMO / MOCK PAYMENT ${nextPayment.status}: ${nextPayment.failure_reason}`,
      metadata: nextPayment,
    });

    await this.saveWorkflowEvent({
      app,
      actorId,
      entityType: ENTITY_OFFER,
      type: TYPE_OFFER,
      title: `Offer Workflow Updated (${updatedOffer.offer_number})`,
      message: `Mock payment status: ${nextPayment.status}`,
      metadata: updatedOffer,
    });

    logger.info('Simulated mock Q1 payment', {
      applicationId,
      mockRef: nextPayment.mock_payment_reference,
      outcome: input.outcome,
      status: nextPayment.status,
      amount: nextPayment.amount,
    });

    let studentRegistered = false;
    let onboardingStatus: string = 'locked';
    let registeredStudent: { student_id: string; admission_no: string; status: string } | null =
      null;
    if (nextPayment.status === 'verified') {
      const { StudentOnboardingWorkflowService } =
        await import('./student-onboarding-workflow.service');
      const regResult =
        await StudentOnboardingWorkflowService.createProvisionalStudentAndEnrollment(
          applicationId,
          actorId,
          app.org_id,
        );
      if (regResult?.student) {
        studentRegistered = true;
        onboardingStatus =
          regResult.confirmation_status === 'confirmed' ? 'completed' : 'in_progress';
        registeredStudent = {
          student_id: regResult.student.student_id,
          admission_no: regResult.student.admission_no,
          status: regResult.student.status,
        };
      }
    }

    return {
      offer: updatedOffer,
      mock_payment: nextPayment,
      verified: nextPayment.status === 'verified',
      registration_unlocked: nextPayment.status === 'verified',
      student_registered: studentRegistered,
      onboarding_status: onboardingStatus,
      student: registeredStudent,
    };
  }

  /**
   * Step 10: Authoritative Backend Student Registration Gate.
   * Must be satisfied BEFORE creating students, student_enrollments, or activating parent onboarding.
   */
  static async assertRegistrationGateSatisfied(applicationId: string): Promise<{
    offer: OfferWorkflowState;
    mock_payment: MockPaymentState;
  }> {
    const app = await prisma.admissions_applications.findUnique({
      where: { application_id: applicationId },
      include: { admission_decisions: true },
    });

    if (!app) {
      throw new ApplicationNotFoundError(applicationId);
    }

    if (
      !app.admission_decisions ||
      app.admission_decisions.decision_status !== admission_decision_status.approved
    ) {
      throw new ApplicationValidationError(
        `Registration Gate Blocked: Admission application must be approved (current: ${app.admission_decisions?.decision_status || 'none'}).`,
      );
    }

    const offer = await this.getLatestMetadata<OfferWorkflowState>(
      applicationId,
      ENTITY_OFFER,
      TYPE_OFFER,
    );
    if (!offer) {
      throw new ApplicationValidationError(
        'Registration Gate Blocked: Offer letter and First-Quarter mock payment request must be generated first.',
      );
    }

    if (offer.parent_response !== 'accepted') {
      throw new ApplicationValidationError(
        `Registration Gate Blocked: Parent must accept the offer letter before student registration (current response: ${offer.parent_response}).`,
      );
    }

    const mockPayment =
      (await this.getLatestMetadata<MockPaymentState>(
        applicationId,
        ENTITY_MOCK_PAYMENT,
        TYPE_MOCK_PAYMENT,
      )) || offer.mock_payment;

    // Check real Finance / Razorpay payment verification first
    const appWithStudent = await prisma.admissions_applications.findUnique({
      where: { application_id: applicationId },
      include: {
        students: { include: { student_enrollments: true } },
      },
    });
    const studentId = appWithStudent?.students?.student_id;
    const enrollmentId = appWithStudent?.students?.student_enrollments?.[0]?.enrollment_id || null;
    let financeVerified = false;
    if (studentId && enrollmentId) {
      const { StudentOnboardingWorkflowService } =
        await import('./student-onboarding-workflow.service');
      const persisted = await StudentOnboardingWorkflowService.getLatestRecord(applicationId);
      const fin = await StudentOnboardingWorkflowService.getProvisionalFinanceAndPaymentStatus(
        studentId,
        enrollmentId,
        persisted?.first_term_due_ids || [],
      );
      financeVerified = fin.razorpay_payment_verified;
    }

    if (!financeVerified && (!mockPayment || mockPayment.status !== 'verified')) {
      throw new ApplicationValidationError(
        `Registration Gate Blocked: First-Term Razorpay payment must be verified by backend before confirmation (current status: ${mockPayment?.status || 'pending'}).`,
      );
    }

    return { offer, mock_payment: mockPayment };
  }

  /**
   * Step 11: Record Parent Onboarding Activation after Student Registration succeeds.
   */
  static async recordOnboardingActivated(params: {
    applicationId: string;
    actorId: string | null;
    studentId: string;
    admissionNo: string;
    parentId: string | null;
    enrollmentId: string | null;
  }): Promise<OnboardingWorkflowState> {
    const app = await AdmissionRepository.findById(params.applicationId);
    if (!app) throw new ApplicationNotFoundError(params.applicationId);

    const existing = await this.getLatestMetadata<OnboardingWorkflowState>(
      params.applicationId,
      ENTITY_ONBOARDING,
      TYPE_ONBOARDING,
    );
    if (existing?.onboarding_activated && existing.student_id === params.studentId) {
      return existing;
    }

    const state: OnboardingWorkflowState = {
      onboarding_activated: true,
      student_id: params.studentId,
      admission_no: params.admissionNo,
      parent_id: params.parentId,
      enrollment_id: params.enrollmentId,
      activated_at: new Date().toISOString(),
      activated_by: params.actorId,
      portal_routes: ['/app/parent/children', '/app/parent/dashboard'],
    };

    await this.saveWorkflowEvent({
      app,
      actorId: params.actorId,
      entityType: ENTITY_ONBOARDING,
      type: TYPE_ONBOARDING,
      title: `Student Registered & Parent Onboarding Activated (${params.admissionNo})`,
      message: `Student registration completed (Admission No: ${params.admissionNo}). Parent onboarding is now active.`,
      metadata: state,
      actionUrl: '/app/parent/children',
    });

    return state;
  }

  /**
   * Complete workflow status snapshot for Admin & Parent UIs.
   */
  static async getWorkflowState(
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

    let scholarshipAssessment: ScholarshipAssessmentState | null = null;
    let offer: OfferWorkflowState | null = null;
    let mockPayment: MockPaymentState | null = null;
    let onboarding: OnboardingWorkflowState | null = null;
    let cashPaymentRequest: CashPaymentRequestState | null = null;

    if (typeof (prisma.notifications as any)?.findMany === 'function') {
      const metaRows = await prisma.notifications.findMany({
        where: {
          entity_id: applicationId,
          type: {
            in: [
              TYPE_SCHOLARSHIP,
              TYPE_OFFER,
              TYPE_MOCK_PAYMENT,
              TYPE_ONBOARDING,
              TYPE_CASH_REQUEST,
            ],
          },
        },
        orderBy: { created_at: 'desc' },
        take: 30,
      });
      for (const row of metaRows) {
        if (
          !scholarshipAssessment &&
          row.entity_type === ENTITY_OFFER &&
          row.type === TYPE_SCHOLARSHIP
        ) {
          scholarshipAssessment = (row.metadata as unknown as ScholarshipAssessmentState) || null;
        } else if (!offer && row.entity_type === ENTITY_OFFER && row.type === TYPE_OFFER) {
          offer = (row.metadata as unknown as OfferWorkflowState) || null;
        } else if (
          !mockPayment &&
          row.entity_type === ENTITY_MOCK_PAYMENT &&
          row.type === TYPE_MOCK_PAYMENT
        ) {
          mockPayment = (row.metadata as unknown as MockPaymentState) || null;
        } else if (
          !onboarding &&
          row.entity_type === ENTITY_ONBOARDING &&
          row.type === TYPE_ONBOARDING
        ) {
          onboarding = (row.metadata as unknown as OnboardingWorkflowState) || null;
        } else if (
          !cashPaymentRequest &&
          row.entity_type === ENTITY_CASH_REQUEST &&
          row.type === TYPE_CASH_REQUEST
        ) {
          cashPaymentRequest = (row.metadata as unknown as CashPaymentRequestState) || null;
        }
        if (scholarshipAssessment && offer && mockPayment && onboarding && cashPaymentRequest)
          break;
      }
    } else {
      [scholarshipAssessment, offer, mockPayment, onboarding, cashPaymentRequest] =
        await Promise.all([
          this.getLatestMetadata<ScholarshipAssessmentState>(
            applicationId,
            ENTITY_OFFER,
            TYPE_SCHOLARSHIP,
          ),
          this.getLatestMetadata<OfferWorkflowState>(applicationId, ENTITY_OFFER, TYPE_OFFER),
          this.getLatestMetadata<MockPaymentState>(
            applicationId,
            ENTITY_MOCK_PAYMENT,
            TYPE_MOCK_PAYMENT,
          ),
          this.getLatestMetadata<OnboardingWorkflowState>(
            applicationId,
            ENTITY_ONBOARDING,
            TYPE_ONBOARDING,
          ),
          this.getLatestMetadata<CashPaymentRequestState>(
            applicationId,
            ENTITY_CASH_REQUEST,
            TYPE_CASH_REQUEST,
          ),
        ]);
    }

    let feePreview: FirstQuarterFeeBreakdown | null = offer?.fee_breakdown || null;
    let feeConfigError: string | null = null;
    if (!feePreview) {
      try {
        feePreview = await this.calculateFirstQuarterFee(
          applicationId,
          orgId,
          userId,
          isParentOnly,
        );
      } catch (err: any) {
        feeConfigError = err?.message || 'Fee structure configuration unavailable';
      }
    }

    // Backfill offer & mock payment for already-approved applications if fee structure is ready
    if (
      app.admission_decisions?.decision_status === admission_decision_status.approved &&
      !offer &&
      feePreview
    ) {
      try {
        const generated = await this.generateOfferAndMockPayment(
          applicationId,
          app.admission_decisions.decided_by || userId || null,
          {
            expiry_days: 14,
            fee_structure_id: feePreview.fee_structure_id,
            installment_plan_id: feePreview.installment_plan_id || undefined,
            auto_send_to_parent: true,
            preloadedApp: app,
            skipDocumentGate: true,
            skipSelectionSave: true,
          },
          app.org_id,
        );
        offer = generated;
        mockPayment = generated.mock_payment;
      } catch (autoErr: any) {
        logger.warn('On-demand offer backfill skipped', {
          applicationId,
          reason: autoErr?.message,
        });
      }
    }

    const effectiveMockPayment = mockPayment || offer?.mock_payment || null;
    let currentStudent: any = app.students || null;
    let currentEnrollment: any = currentStudent?.student_enrollments?.[0] || null;

    const { StudentOnboardingWorkflowService } =
      await import('./student-onboarding-workflow.service');

    const persistedPreCheck = await StudentOnboardingWorkflowService.getLatestRecord(applicationId);
    const existingFinPreCheck =
      currentStudent && currentEnrollment
        ? await StudentOnboardingWorkflowService.getProvisionalFinanceAndPaymentStatus(
            currentStudent.student_id,
            currentEnrollment.enrollment_id,
            persistedPreCheck?.first_term_due_ids || [],
          )
        : null;

    const needsFeeProvision =
      !existingFinPreCheck ||
      !existingFinPreCheck.fee_assigned ||
      (existingFinPreCheck.first_term_due_ids?.length || 0) === 0;

    const needsDiscountReconcile =
      Boolean(existingFinPreCheck) &&
      existingFinPreCheck!.total_paid_amount === 0 &&
      Boolean(feePreview) &&
      existingFinPreCheck!.total_due_amount -
        (existingFinPreCheck!.scholarship_credit_amount || 0) >
        (feePreview?.final_q1_payable ?? 0) + 0.01;

    let didReconcileOrProvision = false;
    // Ensure provisional Student + provisional Enrollment + Finance Fee Assignment + Scholarship discount exist once Offer is accepted
    if (
      offer?.parent_response === 'accepted' &&
      (!currentStudent || !currentEnrollment || needsFeeProvision || needsDiscountReconcile)
    ) {
      try {
        const prov = await StudentOnboardingWorkflowService.createProvisionalStudentAndEnrollment(
          applicationId,
          userId || null,
          app.org_id,
          feePreview || undefined,
        );
        currentStudent = prov.student;
        currentEnrollment = prov.enrollment;
        didReconcileOrProvision = true;
      } catch (provErr: any) {
        logger.warn('On-demand provisional enrollment & Finance mapping skipped', {
          applicationId,
          reason: provErr?.message,
        });
        if (!feeConfigError && provErr?.message) {
          feeConfigError = provErr.message;
        }
      }
    }

    const persistedOnboarding = didReconcileOrProvision
      ? await StudentOnboardingWorkflowService.getLatestRecord(applicationId)
      : persistedPreCheck;

    const financeStatus =
      !didReconcileOrProvision && existingFinPreCheck
        ? existingFinPreCheck
        : currentStudent && currentEnrollment
          ? await StudentOnboardingWorkflowService.getProvisionalFinanceAndPaymentStatus(
              currentStudent.student_id,
              currentEnrollment.enrollment_id,
              persistedOnboarding?.first_term_due_ids || [],
            )
          : {
              fee_assigned: false,
              student_fee_assignment_id: null,
              first_term_due_ids: [],
              total_due_amount: 0,
              total_paid_amount: 0,
              remaining_payable_amount: 0,
              razorpay_payment_verified: false,
              latest_transaction: null,
            };

    const isRegistered = Boolean(currentStudent);
    const isConfirmed =
      Boolean(currentEnrollment) &&
      (persistedOnboarding?.confirmation_status === 'confirmed' ||
        (currentEnrollment?.remarks || '').includes('[CONFIRMATION_STATUS:confirmed]'));
    const confirmationStatus = currentEnrollment
      ? isConfirmed
        ? 'confirmed'
        : 'provisional'
      : null;
    const isPaymentVerified =
      financeStatus.razorpay_payment_verified || effectiveMockPayment?.status === 'verified';
    const isEnrolled = Boolean(currentEnrollment) && isConfirmed;
    const onboardingStatus = isEnrolled
      ? 'completed'
      : persistedOnboarding?.onboarding_status === 'submitted'
        ? 'submitted'
        : isRegistered && isPaymentVerified
          ? 'in_progress'
          : 'locked';

    return {
      application_id: app.application_id,
      application_number: app.application_number,
      application_status: app.status,
      decision_status: app.admission_decisions?.decision_status || null,
      decision_date: app.admission_decisions?.decision_date || null,
      scholarship_assessment: scholarshipAssessment,
      fee_breakdown: offer?.fee_breakdown || feePreview,
      fee_config_error: feeConfigError,
      offer: offer
        ? {
            ...offer,
            mock_payment: effectiveMockPayment,
          }
        : null,
      mock_payment: effectiveMockPayment,
      cash_payment_request: cashPaymentRequest,
      finance_payment: financeStatus,
      razorpay_payment_verified: isPaymentVerified,
      enrollment_id: currentEnrollment?.enrollment_id || null,
      confirmation_status: confirmationStatus,
      student_fee_assignment_id: financeStatus.student_fee_assignment_id,
      first_term_due_ids: financeStatus.first_term_due_ids,
      registration_gate: {
        decision_approved:
          app.admission_decisions?.decision_status === admission_decision_status.approved,
        offer_generated: Boolean(offer),
        offer_sent: offer?.delivery_status === 'sent',
        offer_accepted: offer?.parent_response === 'accepted',
        provisional_enrollment_created: Boolean(currentEnrollment),
        fee_assigned: financeStatus.fee_assigned,
        razorpay_payment_verified: isPaymentVerified,
        mock_payment_verified: isPaymentVerified,
        unlocked:
          app.admission_decisions?.decision_status === admission_decision_status.approved &&
          offer?.parent_response === 'accepted' &&
          isPaymentVerified,
      },
      student_registered: isRegistered,
      student_enrolled: isEnrolled,
      onboarding_status: onboardingStatus,
      student: currentStudent
        ? {
            student_id: currentStudent.student_id,
            admission_no: currentStudent.admission_no,
            status: currentStudent.status,
          }
        : null,
      enrollment: currentEnrollment
        ? {
            enrollment_id: currentEnrollment.enrollment_id,
            confirmation_status: confirmationStatus,
            status: currentEnrollment.status,
            enrollment_date: currentEnrollment.enrollment_date,
            section_id: currentEnrollment.section_id || null,
            section_name: currentEnrollment.sections?.section_name || null,
          }
        : null,
      onboarding: onboarding || {
        onboarding_activated: isRegistered && isPaymentVerified,
        onboarding_status: onboardingStatus,
        student_id: currentStudent?.student_id || null,
        admission_no: currentStudent?.admission_no || null,
        parent_id: persistedOnboarding?.parent_id || null,
        enrollment_id: currentEnrollment?.enrollment_id || null,
        activated_at: null,
        activated_by: null,
        portal_routes: ['/app/parent/children', '/app/parent/dashboard'],
      },
    };
  }

  /**
   * Parent-initiated pending Cash collection request for First-Term Tuition.
   * NEVER marks the fee as paid or unlocks onboarding — requires authorized Finance/Admin confirmation.
   */
  static async requestQ1CashPayment(
    applicationId: string,
    actorId: string | null,
    payload?: { remarks?: string },
    orgId?: string,
    isParentOnly?: boolean,
  ) {
    const app = await AdmissionRepository.findById(
      applicationId,
      orgId,
      isParentOnly ? actorId || undefined : undefined,
    );
    if (!app) throw new ApplicationNotFoundError(applicationId);

    const offer = await this.getLatestMetadata<OfferWorkflowState>(
      applicationId,
      ENTITY_OFFER,
      TYPE_OFFER,
    );
    if (!offer || offer.parent_response !== 'accepted') {
      throw new ApplicationValidationError(
        'Admission offer must be accepted before requesting Cash payment.',
      );
    }

    const { StudentOnboardingWorkflowService } =
      await import('./student-onboarding-workflow.service');
    const prov = await StudentOnboardingWorkflowService.createProvisionalStudentAndEnrollment(
      applicationId,
      actorId,
      app.org_id,
      offer.fee_breakdown,
    );

    const finStatus = await StudentOnboardingWorkflowService.getProvisionalFinanceAndPaymentStatus(
      prov.student.student_id,
      prov.enrollment.enrollment_id,
      prov.first_term_due_ids,
    );

    if (finStatus.razorpay_payment_verified || finStatus.remaining_payable_amount <= 0) {
      throw new ApplicationValidationError('First-Term dues are already settled.');
    }

    const existingReq = await this.getLatestMetadata<CashPaymentRequestState>(
      applicationId,
      ENTITY_CASH_REQUEST,
      TYPE_CASH_REQUEST,
    );
    if (
      existingReq &&
      existingReq.status === 'pending' &&
      Math.abs(existingReq.amount - finStatus.remaining_payable_amount) < 0.01
    ) {
      return {
        success: true,
        already_requested: true,
        cash_payment_request: existingReq,
      };
    }

    const appNo = app.application_number || `APP-${applicationId.slice(0, 8).toUpperCase()}`;
    const studentName = `${prov.student.first_name} ${prov.student.last_name || ''}`.trim();
    const requestRef = `CASH-REQ-${appNo.replace(/[^A-Z0-9]/gi, '').slice(-8)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const requestState: CashPaymentRequestState = {
      request_reference: requestRef,
      status: 'pending',
      amount: finStatus.remaining_payable_amount,
      currency: 'INR',
      student_id: prov.student.student_id,
      student_name: studentName,
      application_number: appNo,
      enrollment_id: prov.enrollment.enrollment_id,
      due_ids: finStatus.first_term_due_ids,
      fee_description: `First-Term Tuition Fee (${offer.offer_number})`,
      instructions:
        'Please pay this exact amount at the School Finance / Admissions Desk and quote your Cash Request Reference. Student Onboarding will unlock automatically once Finance confirms your cash receipt.',
      requested_at: new Date().toISOString(),
      requested_by: actorId,
    };

    await this.saveWorkflowEvent({
      app,
      actorId,
      entityType: ENTITY_CASH_REQUEST,
      type: TYPE_CASH_REQUEST,
      title: `Cash Payment Requested (${requestRef})`,
      message: `Parent requested cash settlement of INR ${finStatus.remaining_payable_amount} for ${studentName} (${appNo}). Pending Finance Desk confirmation.`,
      metadata: requestState,
      actionUrl: '/app/admissions/offers',
    });

    return {
      success: true,
      already_requested: false,
      cash_payment_request: requestState,
    };
  }

  /**
   * Record Cash Q1 payment via Finance PaymentCollectionService.recordOfflinePayment,
   * unlocking Parent Onboarding while keeping Student Enrollment PROVISIONAL.
   */
  static async recordQ1CashPayment(
    applicationId: string,
    actorId: string | null,
    payload?: { transaction_reference?: string; remarks?: string },
    orgId?: string,
    isParentOnly?: boolean,
  ) {
    if (isParentOnly) {
      throw new ApplicationForbiddenError(
        'Cash payments must be recorded by an authorized Finance or Admission officer.',
      );
    }

    const app = await AdmissionRepository.findById(applicationId, orgId);
    if (!app) throw new ApplicationNotFoundError(applicationId);

    if (
      !app.admission_decisions ||
      app.admission_decisions.decision_status !== admission_decision_status.approved
    ) {
      throw new ApplicationValidationError(
        'Admission application must be approved before approving Cash payment.',
      );
    }

    let offer = await this.getLatestMetadata<OfferWorkflowState>(
      applicationId,
      ENTITY_OFFER,
      TYPE_OFFER,
    );
    if (offer && offer.parent_response !== 'accepted') {
      offer = {
        ...offer,
        parent_response: 'accepted',
        responded_at: new Date().toISOString(),
        responded_by: actorId,
        response_remarks: payload?.remarks?.trim() || 'Accepted upon Admin Cash Payment approval',
      };
      await this.saveWorkflowEvent({
        app,
        actorId,
        entityType: ENTITY_OFFER,
        type: TYPE_OFFER,
        title: 'Cash Payment & Offer Accepted',
        message: `Admin approved cash payment for ${offer.offer_number}.`,
        metadata: offer,
      });
    }

    const { StudentOnboardingWorkflowService } =
      await import('./student-onboarding-workflow.service');

    let studentId: string | undefined = app.students?.student_id;
    let enrollmentId: string | undefined = app.students?.student_enrollments?.[0]?.enrollment_id;
    let dueIds: string[] = [];

    if (!studentId || !enrollmentId) {
      const prov = await StudentOnboardingWorkflowService.createProvisionalStudentAndEnrollment(
        applicationId,
        actorId,
        app.org_id,
        offer?.fee_breakdown,
      );
      studentId = prov.student.student_id;
      enrollmentId = prov.enrollment.enrollment_id;
      dueIds = prov.first_term_due_ids;
    } else {
      const existingRec = await StudentOnboardingWorkflowService.getLatestRecord(applicationId);
      dueIds = existingRec?.first_term_due_ids || [];
    }

    const finStatus = await StudentOnboardingWorkflowService.getProvisionalFinanceAndPaymentStatus(
      studentId!,
      enrollmentId!,
      dueIds,
    );

    if (finStatus.razorpay_payment_verified) {
      return {
        success: true,
        already_paid: true,
        confirmation_status: 'provisional',
        onboarding_unlocked: true,
        receipt: null,
        finance_payment: finStatus,
      };
    }

    if (!finStatus.first_term_due_ids.length || finStatus.remaining_payable_amount <= 0) {
      throw new ApplicationValidationError('No pending First-Term dues found to settle.');
    }

    const { PaymentCollectionService } =
      await import('../../fees/services/PaymentCollectionService');
    const cashRef =
      payload?.transaction_reference?.trim() ||
      `CASH-Q1-${app.application_number || applicationId.slice(0, 8).toUpperCase()}`;

    const offlineResult = await PaymentCollectionService.recordOfflinePayment(app.org_id, actorId, {
      studentId: studentId!,
      due_ids: finStatus.first_term_due_ids,
      amount: finStatus.remaining_payable_amount,
      paymentMethod: 'cash',
      transactionReference: cashRef,
      notes:
        payload?.remarks?.trim() ||
        `Admission Cash Settlement (${offer?.offer_number || app.application_number || applicationId.slice(0, 8)})`,
    });

    const updatedFin = {
      ...finStatus,
      total_paid_amount: roundMoney(
        finStatus.total_paid_amount + finStatus.remaining_payable_amount,
      ),
      remaining_payable_amount: 0,
      razorpay_payment_verified: true,
      latest_transaction: {
        payment_transaction_id: offlineResult.transaction?.transaction_id || null,
        gateway_name: 'Offline Manual',
        gateway_order_id: offlineResult.transaction?.order_reference || null,
        gateway_transaction_id: cashRef,
        amount: finStatus.remaining_payable_amount,
        status: 'success',
        transaction_date: offlineResult.transaction?.transaction_date || new Date().toISOString(),
      },
    };

    const existingReq = await this.getLatestMetadata<CashPaymentRequestState>(
      applicationId,
      ENTITY_CASH_REQUEST,
      TYPE_CASH_REQUEST,
    );
    if (existingReq && existingReq.status === 'pending') {
      await this.saveWorkflowEvent({
        app,
        actorId,
        entityType: ENTITY_CASH_REQUEST,
        type: TYPE_CASH_REQUEST,
        title: `Cash Payment Confirmed (${existingReq.request_reference})`,
        message: `Finance confirmed cash receipt ${cashRef} for INR ${finStatus.remaining_payable_amount}. Student Onboarding is now unlocked.`,
        metadata: {
          ...existingReq,
          status: 'confirmed',
          confirmed_at: new Date().toISOString(),
          confirmed_by: actorId,
          transaction_reference: cashRef,
        },
        actionUrl: '/app/admissions/fees',
      });
    }

    return {
      success: true,
      already_paid: false,
      confirmation_status: 'provisional',
      onboarding_unlocked: true,
      receipt: offlineResult.receipt || null,
      transaction: offlineResult.transaction || null,
      finance_payment: updatedFin,
    };
  }
}
