import prisma from '../../../lib/prismaClient';
import { admission_decision_status, application_status } from '@prisma/client';
import { AdmissionDecisionRepository } from '../repositories/admission.decision.repository';
import { AdmissionRepository } from '../repositories/admission.repository';
import { ApplicationNotFoundError, ApplicationValidationError } from '../errors/admission.errors';
import { RecordDecisionDto } from '../dto/request/record-decision.dto';
import { AdmissionEvents, ApplicationEventType } from '../events/admission.events';
import { logger } from '../../../utils/logger';

export class AdmissionDecisionService {
  static async recordDecision(
    applicationId: string,
    createdBy: string | null,
    dto: RecordDecisionDto,
    orgId?: string,
  ) {
    const app = await AdmissionRepository.findById(applicationId, orgId);
    if (!app) {
      throw new ApplicationNotFoundError(applicationId);
    }

    // Document Completeness Gate for Approval
    if (dto.decision_status === admission_decision_status.approved) {
      const [uploadedDocs, mandatoryDocTypes] = await Promise.all([
        prisma.admission_documents.findMany({
          where: { application_id: applicationId },
          select: { document_id: true, document_type_id: true, verify_status: true },
        }),
        prisma.document_types.findMany({
          where: { org_id: app.org_id, is_mandatory: true, is_active: true },
          select: { document_type_id: true, document_name: true },
        }),
      ]);

      if (uploadedDocs.length === 0) {
        throw new ApplicationValidationError(
          'Document completeness gate: Applicant documents must be submitted and verified before approving or sending an offer letter.',
        );
      }

      const uploadedTypeIds = new Set(uploadedDocs.map((d) => d.document_type_id));
      const missingMandatory = mandatoryDocTypes.filter(
        (dt) => !uploadedTypeIds.has(dt.document_type_id),
      );
      if (missingMandatory.length > 0) {
        const missingNames = missingMandatory.map((m) => m.document_name).join(', ');
        throw new ApplicationValidationError(
          `Document completeness gate: Mandatory documents not submitted (${missingNames}).`,
        );
      }

      const unverifiedDocs = uploadedDocs.filter((d) => d.verify_status !== 'verified');
      if (unverifiedDocs.length > 0) {
        throw new ApplicationValidationError(
          'Document completeness gate: All uploaded documents must be verified before approving admission decision',
        );
      }
    }

    // Determine target application_status and lead_stage based on decision
    let targetStatus: application_status | null = null;
    let targetLeadStage: import('@prisma/client').lead_stage | null = null;

    if (dto.decision_status === admission_decision_status.approved) {
      targetStatus = application_status.approved;
      targetLeadStage = 'admission_approved';
    } else if (dto.decision_status === admission_decision_status.waitlisted) {
      targetStatus = application_status.waitlisted;
      targetLeadStage = 'waitlisted';
    } else if (dto.decision_status === admission_decision_status.rejected) {
      targetStatus = application_status.rejected;
      targetLeadStage = 'rejected';
    } else if (dto.decision_status === admission_decision_status.withdrawn) {
      targetStatus = application_status.withdrawn;
      // Note: lead_stage enum does not have a 'withdrawn' stage, so leads.stage remains unchanged.
    }

    if (dto.decision_status === admission_decision_status.approved && dto.fee_structure_id) {
      const { StudentOnboardingWorkflowService } =
        await import('./student-onboarding-workflow.service');
      await StudentOnboardingWorkflowService.validatePublishedFeeStructureForApplication(
        app,
        dto.fee_structure_id,
      );
    }

    // Atomic transaction for decision + application status + lead stage sync
    const decision = await prisma.$transaction(async (tx) => {
      const dec = await AdmissionDecisionRepository.upsert(applicationId, createdBy, dto, tx);
      if (targetStatus) {
        await tx.admissions_applications.update({
          where: { application_id: applicationId },
          data: {
            status: targetStatus,
            updated_at: new Date(),
            updated_by: createdBy || undefined,
          },
        });
      }

      if (app.lead_id && targetLeadStage) {
        await tx.leads.update({
          where: { lead_id: app.lead_id },
          data: {
            stage: targetLeadStage,
            updated_at: new Date(),
            updated_by: createdBy || undefined,
          },
        });
      }

      return dec;
    });

    logger.info(`Decision recorded for application ${applicationId}: ${decision.decision_status}`, {
      applicationId,
      decisionId: decision.decision_id,
      decisionStatus: decision.decision_status,
      targetStatus,
      targetLeadStage,
      createdBy,
    });

    // Post-commit event emission
    await AdmissionEvents.publish(ApplicationEventType.DECISION_RECORDED, {
      applicationId,
      orgId: app.org_id,
      performedBy: createdBy,
      timestamp: new Date().toISOString(),
      metadata: { decisionId: decision.decision_id, decisionStatus: decision.decision_status },
    });

    if (dto.decision_status === admission_decision_status.approved) {
      await AdmissionEvents.publish(ApplicationEventType.APPROVED, {
        applicationId,
        orgId: app.org_id,
        performedBy: createdBy,
        timestamp: new Date().toISOString(),
      });

      // Apply scholarship/concession assessment & generate Offer Letter using selected Finance Fee Structure
      try {
        const { AdmissionOnboardingWorkflowService } =
          await import('./admission-onboarding-workflow.service');
        if (dto.scholarship_percentage !== undefined || dto.concession_value !== undefined) {
          await AdmissionOnboardingWorkflowService.assessScholarship(
            applicationId,
            createdBy,
            {
              scholarship_name: 'Admission Merit Scholarship',
              scholarship_type: 'merit',
              scholarship_mode: 'percentage',
              scholarship_value: dto.scholarship_percentage ?? 0,
              scholarship_status: dto.scholarship_status || 'approved',
              concession_name: 'Admission Concession',
              concession_mode: dto.concession_mode || 'fixed_amount',
              concession_value: dto.concession_value ?? 0,
              concession_status: dto.concession_status || 'recommended',
            },
            app.org_id,
          );
        }
        await AdmissionOnboardingWorkflowService.generateOfferAndMockPayment(
          applicationId,
          createdBy,
          {
            offer_expiry_date: dto.offer_expiry_date || undefined,
            expiry_days: 14,
            force_reissue: Boolean(dto.fee_structure_id),
            fee_structure_id: dto.fee_structure_id || undefined,
            installment_plan_id: dto.installment_plan_id || undefined,
          },
          app.org_id,
        );
        await AdmissionOnboardingWorkflowService.sendOfferToParent(
          applicationId,
          createdBy,
          app.org_id,
        );
        if (dto.fee_structure_id) {
          const { StudentOnboardingWorkflowService } =
            await import('./student-onboarding-workflow.service');
          await StudentOnboardingWorkflowService.assignFeeStructureByAdmin(
            applicationId,
            createdBy,
            {
              fee_structure_id: dto.fee_structure_id,
              installment_plan_id: dto.installment_plan_id || undefined,
            },
            app.org_id,
          );
        }
      } catch (offerErr: any) {
        logger.warn('Auto offer/mock-payment generation skipped after approval', {
          applicationId,
          reason: offerErr?.message,
        });
      }
    } else if (dto.decision_status === admission_decision_status.rejected) {
      await AdmissionEvents.publish(ApplicationEventType.REJECTED, {
        applicationId,
        orgId: app.org_id,
        performedBy: createdBy,
        timestamp: new Date().toISOString(),
      });
    }

    return decision;
  }

  static async getDecisionByApplication(
    applicationId: string,
    orgId?: string,
    parentUserId?: string,
  ) {
    const app = await AdmissionRepository.findById(applicationId, orgId, parentUserId);
    if (!app) {
      throw new ApplicationNotFoundError(applicationId);
    }

    return AdmissionDecisionRepository.findByApplicationId(applicationId);
  }
}
