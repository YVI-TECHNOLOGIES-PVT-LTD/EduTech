import { Router } from 'express';
import { checkPermission } from '../../../rbac/rbac.middleware';
import { checkIdempotency } from '../../../middlewares/idempotency.middleware';
import { uploadSingleMiddleware } from '../../../middlewares/upload.middleware';
import { AdmissionController } from '../controllers/admission.controller';
import { AdmissionDocumentController } from '../controllers/admission-document.controller';
import { AdmissionAssessmentController } from '../controllers/admission-assessment.controller';
import { AdmissionDecisionController } from '../controllers/admission-decision.controller';
import { AdmissionPaymentController } from '../controllers/admission-payment.controller';
import { AdmissionAnalyticsController } from '../controllers/admission-analytics.controller';
import { AdmissionOnboardingWorkflowController } from '../controllers/admission-onboarding-workflow.controller';
import { StaffController } from '../../staff-management/controllers/staff.controller';
import { AdmissionPolicy } from '../policies/admission.policy';

export const admissionRouter = Router();

// Analytics & Dashboard
admissionRouter.get(
  '/dashboard',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionAnalyticsController.getDashboard,
);
admissionRouter.get(
  '/pending',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionAnalyticsController.getPendingItems,
);
admissionRouter.get(
  '/search',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionController.search,
);

// Assessment Platform Endpoints (Configs, Analytics, Candidate Queue, Dynamic Examiners)
admissionRouter.get(
  '/assessment-configs',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionAssessmentController.getConfigs,
);
admissionRouter.post(
  '/assessment-configs',
  checkPermission(AdmissionPolicy.canManageAssessments()),
  checkIdempotency,
  AdmissionAssessmentController.upsertConfig,
);
admissionRouter.get(
  '/assessment-analytics',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionAssessmentController.getAnalytics,
);
admissionRouter.get(
  '/assessments',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionAssessmentController.listAssessments,
);
admissionRouter.get(
  '/examiners',
  checkPermission(AdmissionPolicy.canView()),
  StaffController.getExaminers,
);

// Application CRUD
admissionRouter.post(
  '/',
  checkPermission(AdmissionPolicy.canCreate()),
  checkIdempotency,
  AdmissionController.create,
);
admissionRouter.get('/', checkPermission(AdmissionPolicy.canView()), AdmissionController.search);
admissionRouter.get(
  '/mine',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionController.getMine,
);
admissionRouter.get(
  '/document-types',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionDocumentController.getDocumentTypes,
);
admissionRouter.get(
  '/fee-config',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionPaymentController.getFeeConfig,
);
admissionRouter.get(
  '/:id',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionController.getById,
);
admissionRouter.patch(
  '/:id',
  checkPermission(AdmissionPolicy.canUpdate()),
  AdmissionController.update,
);
admissionRouter.delete(
  '/:id',
  checkPermission(AdmissionPolicy.canDelete()),
  AdmissionController.delete,
);
admissionRouter.patch(
  '/:id/status',
  checkPermission(AdmissionPolicy.canUpdate()),
  checkIdempotency,
  AdmissionController.updateStatus,
);

// Timeline
admissionRouter.get(
  '/:id/timeline',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionAnalyticsController.getTimeline,
);

// Child Resources: Documents
admissionRouter.post(
  '/:id/documents',
  checkPermission(AdmissionPolicy.canUploadDocument()),
  uploadSingleMiddleware,
  checkIdempotency,
  AdmissionDocumentController.upload,
);
admissionRouter.get(
  '/:id/documents',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionDocumentController.getByApplicationId,
);
admissionRouter.get(
  '/documents/:id/signed-url',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionDocumentController.getSignedUrl,
);
admissionRouter.patch(
  '/documents/:id/verify',
  checkPermission(AdmissionPolicy.canManageDocuments()),
  AdmissionDocumentController.verify,
);
admissionRouter.post(
  '/documents/bulk-verify',
  checkPermission(AdmissionPolicy.canManageDocuments()),
  checkIdempotency,
  AdmissionDocumentController.bulkVerify,
);
admissionRouter.post(
  '/:id/documents/bulk-verify',
  checkPermission(AdmissionPolicy.canManageDocuments()),
  checkIdempotency,
  AdmissionDocumentController.bulkVerify,
);
admissionRouter.delete(
  '/documents/:id',
  checkPermission(AdmissionPolicy.canManageDocuments()),
  AdmissionDocumentController.delete,
);

// Child Resources: Assessment
admissionRouter.post(
  '/:id/assessment',
  checkPermission(AdmissionPolicy.canManageAssessments()),
  checkIdempotency,
  AdmissionAssessmentController.record,
);
admissionRouter.get(
  '/:id/assessment',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionAssessmentController.getByApplicationId,
);

// Child Resources: Decision
admissionRouter.post(
  '/:id/decision',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionDecisionController.record,
);
admissionRouter.get(
  '/:id/decision',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionDecisionController.getByApplicationId,
);

// Child Resources: Payment & Fee Calculation
admissionRouter.get(
  '/:id/fee',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionPaymentController.getFee,
);
admissionRouter.post(
  '/:id/payment',
  checkPermission(AdmissionPolicy.canManagePayments()),
  checkIdempotency,
  AdmissionPaymentController.record,
);
admissionRouter.get(
  '/:id/payment',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionPaymentController.getByApplicationId,
);
admissionRouter.get(
  '/:id/receipt',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionPaymentController.getReceipt,
);

// End-to-End Admission -> Scholarship -> Q1 Fee -> Offer -> Mock Payment -> Registration Gate
admissionRouter.get(
  '/:id/workflow',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionOnboardingWorkflowController.getWorkflow,
);
admissionRouter.get(
  '/:id/q1-fee',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionOnboardingWorkflowController.getFirstQuarterFee,
);
admissionRouter.post(
  '/:id/scholarship-assessment',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.assessScholarship,
);
admissionRouter.post(
  '/:id/offer/generate',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.generateOffer,
);
admissionRouter.post(
  '/:id/offer/send',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.sendOffer,
);
admissionRouter.post(
  '/:id/offer/respond',
  checkPermission(AdmissionPolicy.canUpdate()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.respondToOffer,
);
admissionRouter.post(
  '/:id/mock-payment/simulate',
  checkPermission(AdmissionPolicy.canUpdate()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.simulateMockPayment,
);
admissionRouter.post(
  '/:id/q1-cash-request',
  checkPermission(AdmissionPolicy.canUpdate()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.requestQ1CashPayment,
);
admissionRouter.post(
  '/:id/q1-cash-payment',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.recordQ1CashPayment,
);
admissionRouter.post(
  '/:id/register-student',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.registerStudent,
);
admissionRouter.get(
  '/:id/onboarding',
  checkPermission(AdmissionPolicy.canView()),
  AdmissionOnboardingWorkflowController.getOnboarding,
);
admissionRouter.put(
  '/:id/onboarding/draft',
  checkPermission(AdmissionPolicy.canUpdate()),
  AdmissionOnboardingWorkflowController.saveOnboardingDraft,
);
admissionRouter.post(
  '/:id/onboarding/submit',
  checkPermission(AdmissionPolicy.canUpdate()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.submitOnboarding,
);
admissionRouter.get(
  '/:id/fee-structures',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  AdmissionOnboardingWorkflowController.getFeeStructures,
);
admissionRouter.post(
  '/:id/assign-fee-structure',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.assignFeeStructure,
);
admissionRouter.post(
  '/:id/confirm-enrolment',
  checkPermission(AdmissionPolicy.canManageDecisions()),
  checkIdempotency,
  AdmissionOnboardingWorkflowController.confirmEnrolment,
);
