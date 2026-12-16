import { Request, Response } from 'express';
import { z } from 'zod';
import { AccountDeletionService } from '../services/account-deletion.service';

const createDeletionSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
  confirmDeletion: z.boolean(),
  confirmationText: z.string().trim().max(100).optional(),
});

const cancelDeletionSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

const reviewDeletionSchema = z.object({
  decision: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED']),
  rejectionReason: z.string().trim().max(1000).optional(),
  adminNotes: z.string().trim().max(1000).optional(),
});

const completeDeletionSchema = z.object({
  adminNotes: z.string().trim().max(1000).optional(),
});

const uuidSchema = z.string().uuid();

export class AccountDeletionController {
  static async getMyOverview(req: Request, res: Response) {
    try {
      const user = req.context?.user;
      if (!user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const data = await AccountDeletionService.getMyDeletionOverview(user.org_id, user.id);
      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        success: false,
        message: err?.message || 'Failed to load account deletion overview',
      });
    }
  }

  static async createRequest(req: Request, res: Response) {
    try {
      const user = req.context?.user;
      if (!user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const parsed = createDeletionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Invalid request payload',
        });
      }

      const result = await AccountDeletionService.createDeletionRequest({
        orgId: user.org_id,
        userId: user.id,
        reason: parsed.data.reason,
        confirmDeletion: parsed.data.confirmDeletion,
        confirmationText: parsed.data.confirmationText,
      });

      return res.status(result.idempotentReused ? 200 : 201).json({
        success: true,
        idempotentReused: result.idempotentReused,
        data: result.request,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        success: false,
        message: err?.message || 'Failed to submit account deletion request',
      });
    }
  }

  static async cancelMyRequest(req: Request, res: Response) {
    try {
      const user = req.context?.user;
      if (!user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const idParsed = uuidSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        return res.status(400).json({ success: false, message: 'Invalid deletion request ID' });
      }

      const bodyParsed = cancelDeletionSchema.safeParse(req.body || {});
      if (!bodyParsed.success) {
        return res.status(400).json({
          success: false,
          message: bodyParsed.error.issues[0]?.message || 'Invalid cancellation payload',
        });
      }

      const updated = await AccountDeletionService.cancelMyDeletionRequest({
        orgId: user.org_id,
        userId: user.id,
        ticketId: idParsed.data,
        note: bodyParsed.data.note,
      });

      return res.json({ success: true, data: updated });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        success: false,
        message: err?.message || 'Failed to cancel deletion request',
      });
    }
  }

  static async listAdminRequests(req: Request, res: Response) {
    try {
      const user = req.context?.user;
      if (!user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;

      const data = await AccountDeletionService.listAdminRequests({
        orgId: user.org_id,
        status,
        search,
      });

      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        success: false,
        message: err?.message || 'Failed to list account deletion requests',
      });
    }
  }

  static async reviewAdminRequest(req: Request, res: Response) {
    try {
      const user = req.context?.user;
      if (!user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const idParsed = uuidSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        return res.status(400).json({ success: false, message: 'Invalid deletion request ID' });
      }

      const bodyParsed = reviewDeletionSchema.safeParse(req.body);
      if (!bodyParsed.success) {
        return res.status(400).json({
          success: false,
          message: bodyParsed.error.issues[0]?.message || 'Invalid review payload',
        });
      }

      const updated = await AccountDeletionService.reviewAdminRequest({
        orgId: user.org_id,
        adminUserId: user.id,
        adminName: user.full_name || user.email,
        ticketId: idParsed.data,
        decision: bodyParsed.data.decision,
        rejectionReason: bodyParsed.data.rejectionReason,
        adminNotes: bodyParsed.data.adminNotes,
      });

      return res.json({ success: true, data: updated });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        success: false,
        message: err?.message || 'Failed to review deletion request',
      });
    }
  }

  static async completeAdminRequest(req: Request, res: Response) {
    try {
      const user = req.context?.user;
      if (!user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const idParsed = uuidSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        return res.status(400).json({ success: false, message: 'Invalid deletion request ID' });
      }

      const bodyParsed = completeDeletionSchema.safeParse(req.body || {});
      if (!bodyParsed.success) {
        return res.status(400).json({
          success: false,
          message: bodyParsed.error.issues[0]?.message || 'Invalid completion payload',
        });
      }

      const updated = await AccountDeletionService.completeAdminRequest({
        orgId: user.org_id,
        adminUserId: user.id,
        adminName: user.full_name || user.email,
        ticketId: idParsed.data,
        adminNotes: bodyParsed.data.adminNotes,
      });

      return res.json({ success: true, data: updated });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        success: false,
        message: err?.message || 'Failed to complete deletion request',
      });
    }
  }
}
