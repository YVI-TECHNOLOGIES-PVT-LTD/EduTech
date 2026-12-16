import { Request, Response } from 'express';
import { z } from 'zod';
import { AdmissionOnboardingWorkflowService } from '../services/admission-onboarding-workflow.service';
import { StudentOnboardingWorkflowService } from '../services/student-onboarding-workflow.service';
import { ApplicationError } from '../errors/admission.errors';

const assessScholarshipSchema = z.object({
  scholarship_name: z.string().trim().max(150).optional(),
  scholarship_type: z.string().trim().max(60).optional(),
  scholarship_mode: z.enum(['percentage', 'fixed_amount']).optional(),
  scholarship_value: z.number().min(0).optional(),
  scholarship_status: z.enum(['recommended', 'approved', 'rejected']).optional(),
  concession_name: z.string().trim().max(150).optional(),
  concession_mode: z.enum(['percentage', 'fixed_amount']).optional(),
  concession_value: z.number().min(0).optional(),
  concession_status: z.enum(['recommended', 'approved', 'rejected']).optional(),
  remarks: z.string().trim().max(1000).optional(),
});

const generateOfferSchema = z.object({
  template_id: z.string().trim().max(100).optional(),
  expiry_days: z.number().int().min(1).max(180).optional(),
  offer_expiry_date: z.string().optional(),
  conditions: z.string().trim().max(2000).optional(),
  force_reissue: z.boolean().optional(),
  fee_structure_id: z.string().uuid().optional(),
  installment_plan_id: z.string().uuid().optional(),
});

const respondOfferSchema = z.object({
  response: z.enum(['accepted', 'declined']),
  remarks: z.string().trim().max(1000).optional(),
});

const simulateMockPaymentSchema = z.object({
  outcome: z.enum(['successful', 'failed', 'cancelled']),
  mock_payment_reference: z.string().trim().max(100).optional(),
  payment_method: z.string().trim().max(50).optional(),
});

const registerStudentSchema = z.object({
  section_id: z.string().uuid().optional(),
  roll_number: z.string().trim().max(30).optional(),
  remarks: z.string().trim().max(500).optional(),
});

const assignFeeStructureSchema = z.object({
  fee_structure_id: z.string().uuid(),
  installment_plan_id: z.string().uuid().optional(),
});

function extractUserContext(req: Request) {
  const user = (req as any).context?.user || (req as any).user;
  const userId = user?.id || user?.user_id || null;
  const userRoles: string[] = user?.roles || [];
  const isOnlyParent =
    userRoles.includes('PARENT') &&
    !userRoles.some((r: string) =>
      ['SUPERADMIN', 'ADMIN', 'FRONT_OFFICE', 'ADMISSION_OFFICER', 'STAFF'].includes(r),
    );
  const orgId = user?.org_id || user?.school_id;
  return { userId, orgId, isOnlyParent };
}

function handleError(res: Response, error: any) {
  if (error instanceof ApplicationError) {
    return res.status(error.statusCode).json({ error: error.message, code: error.code });
  }
  const status = error?.statusCode || 400;
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: error?.message || 'Internal server error',
  });
}

export class AdmissionOnboardingWorkflowController {
  static async getWorkflow(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.getWorkflowState(
        id,
        orgId,
        userId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async getFirstQuarterFee(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.calculateFirstQuarterFee(
        id,
        orgId,
        userId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async assessScholarship(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const parsed = assessScholarshipSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const { userId, orgId } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.assessScholarship(
        id,
        userId,
        parsed.data,
        orgId,
      );
      return res.status(200).json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async generateOffer(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const parsed = generateOfferSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const { userId, orgId } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.generateOfferAndMockPayment(
        id,
        userId,
        parsed.data,
        orgId,
      );
      return res.status(201).json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async sendOffer(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.sendOfferToParent(id, userId, orgId);
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async respondToOffer(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const parsed = respondOfferSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.respondToOffer(
        id,
        userId,
        parsed.data.response,
        parsed.data.remarks,
        orgId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async simulateMockPayment(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const parsed = simulateMockPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.simulateMockPayment(
        id,
        userId,
        parsed.data,
        orgId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async requestQ1CashPayment(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.requestQ1CashPayment(
        id,
        userId,
        req.body || {},
        orgId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async recordQ1CashPayment(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await AdmissionOnboardingWorkflowService.recordQ1CashPayment(
        id,
        userId,
        req.body || {},
        orgId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async registerStudent(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const parsed = registerStudentSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const { userId, orgId } = extractUserContext(req);
      const { StudentService } = await import('../../student-management/services/student.service');
      const result = await StudentService.convertApplicationToStudent(
        id,
        userId,
        orgId,
        parsed.data,
      );
      return res.status(201).json(result);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async getOnboarding(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await StudentOnboardingWorkflowService.getOnboardingFormConfigAndDraft(
        id,
        orgId,
        userId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async saveOnboardingDraft(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await StudentOnboardingWorkflowService.saveOnboardingDraft(
        id,
        userId,
        req.body || {},
        orgId,
        isOnlyParent,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async submitOnboarding(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId, isOnlyParent } = extractUserContext(req);
      const data = await StudentOnboardingWorkflowService.submitOnboardingAndFinalizeEnrollment(
        id,
        userId,
        req.body || {},
        orgId,
        isOnlyParent,
      );
      return res.status(201).json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async getFeeStructures(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { orgId } = extractUserContext(req);
      const data = await StudentOnboardingWorkflowService.getPublishedFeeStructuresForApplication(
        id,
        orgId,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async assignFeeStructure(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const parsed = assignFeeStructureSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const { userId, orgId } = extractUserContext(req);
      const data = await StudentOnboardingWorkflowService.assignFeeStructureByAdmin(
        id,
        userId,
        parsed.data,
        orgId,
      );
      return res.status(201).json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async confirmEnrolment(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { userId, orgId } = extractUserContext(req);
      const data = await StudentOnboardingWorkflowService.confirmEnrolmentByAdmin(
        id,
        userId,
        orgId,
      );
      return res.json(data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }
}
