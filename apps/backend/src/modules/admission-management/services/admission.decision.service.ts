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

    // Document Completeness Gate & Published Fee Structure Validation for Approval (in parallel)
    let validatedFeeStructure: any = null;
    if (dto.decision_status === admission_decision_status.approved) {
      const feeValidationPromise = dto.fee_structure_id
        ? import('./student-onboarding-workflow.service').then(
            ({ StudentOnboardingWorkflowService }) =>
              StudentOnboardingWorkflowService.validatePublishedFeeStructureForApplication(
                app,
                dto.fee_structure_id!,
              ),
          )
        : Promise.resolve(null);

      const [uploadedDocs, mandatoryDocTypes, feeStruct] = await Promise.all([
        prisma.admission_documents.findMany({
          where: { application_id: applicationId },
          select: { document_id: true, document_type_id: true, verify_status: true },
        }),
        prisma.document_types.findMany({
          where: { org_id: app.org_id, is_mandatory: true, is_active: true },
          select: { document_type_id: true, document_name: true },
        }),
        feeValidationPromise,
      ]);
      validatedFeeStructure = feeStruct;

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

    const effectiveOfferExpiryIso =
      dto.decision_status === admission_decision_status.approved
        ? dto.offer_expiry_date && dto.offer_expiry_date.trim() !== ''
          ? new Date(dto.offer_expiry_date).toISOString()
          : new Date(Date.now() + 14 * 86400000).toISOString()
        : dto.offer_expiry_date;

    const effectiveScholarshipPct =
      dto.decision_status === admission_decision_status.approved &&
      dto.scholarship_percentage !== undefined
        ? (dto.scholarship_status || 'approved') === 'approved'
          ? dto.scholarship_percentage
          : 0
        : dto.scholarship_percentage;

    const decisionDtoForTx: RecordDecisionDto = {
      ...dto,
      offer_expiry_date: effectiveOfferExpiryIso,
      scholarship_percentage: effectiveScholarshipPct,
    };

    // Atomic transaction for decision + application status + lead stage sync
    const decision = await prisma.$transaction(async (tx) => {
      const dec = await AdmissionDecisionRepository.upsert(
        applicationId,
        createdBy,
        decisionDtoForTx,
        tx,
      );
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

      // Apply scholarship/concession assessment & generate+send Offer Letter using selected Finance Fee Structure.
      // Heavy provisional student/ledger creation runs cleanly on Offer Acceptance (respondToOffer)
      // or via Offer Workspace, keeping approval response fast and timeout-free.
      let workflowWarning: string | null = null;
      const appWithDecision = {
        ...app,
        status: targetStatus || app.status,
        admission_decisions: decision,
      };
      try {
        const { AdmissionOnboardingWorkflowService } =
          await import('./admission-onboarding-workflow.service');

        const saveSelectionPromise = dto.fee_structure_id
          ? AdmissionOnboardingWorkflowService.saveFeeStructureSelection(
              applicationId,
              createdBy,
              {
                fee_structure_id: dto.fee_structure_id,
                installment_plan_id: dto.installment_plan_id || undefined,
              },
              appWithDecision,
            )
          : Promise.resolve(null);

        const scholarshipPromise =
          dto.scholarship_percentage !== undefined || dto.concession_value !== undefined
            ? AdmissionOnboardingWorkflowService.assessScholarship(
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
                { preloadedApp: appWithDecision, skipDecisionSync: true },
              )
            : Promise.resolve(undefined);

        const [, assessedScholarship] = await Promise.all([
          saveSelectionPromise,
          scholarshipPromise,
        ]);

        await AdmissionOnboardingWorkflowService.generateOfferAndMockPayment(
          applicationId,
          createdBy,
          {
            offer_expiry_date: effectiveOfferExpiryIso || undefined,
            expiry_days: 14,
            force_reissue: Boolean(dto.fee_structure_id),
            fee_structure_id: dto.fee_structure_id || undefined,
            installment_plan_id: dto.installment_plan_id || undefined,
            auto_send_to_parent: true,
            preloadedApp: appWithDecision,
            preloadedFeeStructure: validatedFeeStructure || undefined,
            preloadedAssessment: assessedScholarship,
            skipDocumentGate: true,
            skipSelectionSave: true,
          },
          app.org_id,
        );
      } catch (offerErr: any) {
        workflowWarning = offerErr?.message || 'Offer workflow post-approval step skipped';
        const logFn = dto.fee_structure_id ? logger.error.bind(logger) : logger.warn.bind(logger);
        logFn('Auto offer/mock-payment generation skipped after approval', {
          applicationId,
          feeStructureId: dto.fee_structure_id || null,
          reason: offerErr?.message,
        });
      }
      if (workflowWarning) {
        return { ...decision, workflow_warning: workflowWarning };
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
