import { Request, Response } from 'express';
import prisma from '../../../lib/prismaClient';
import {
  StudentDocumentService,
  createDocumentTypeSchema,
  updateDocumentTypeSchema,
  verifyStudentDocumentSchema,
} from '../services/student-document.service';
import { AdmissionDocumentService } from '../../admission-management/services/admission.document.service';
import { StudentError } from '../errors/student.errors';

function extractOrgId(req: Request): string {
  const orgId =
    req.context?.user?.org_id || req.context?.user?.school_id || (req as any).tenantOrgId;
  if (!orgId) {
    throw new StudentError('Tenant context is required', 401, 'UNAUTHORIZED');
  }
  return orgId;
}

function extractUserId(req: Request): string | null {
  return req.context?.user?.id || (req as any).user?.user_id || (req as any).user?.id || null;
}

export class StudentDocumentController {
  static async listQueue(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const status =
        req.query.verify_status === 'pending' ||
        req.query.verify_status === 'verified' ||
        req.query.verify_status === 'rejected'
          ? req.query.verify_status
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const data = await StudentDocumentService.listVerificationQueue(orgId, {
        verify_status: status,
        search,
        page,
        limit,
      });
      return res.json({ success: true, data: data.items, meta: data.meta });
    } catch (error: any) {
      if (error instanceof StudentError) {
        return res.status(error.statusCode).json({ error: error.message, code: error.code });
      }
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }

  static async getStudentDocuments(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const { id } = req.params;
      const student = await prisma.students.findFirst({
        where: { student_id: id, org_id: orgId },
        select: { student_id: true, application_id: true },
      });
      if (!student) {
        return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
      }
      const data = await StudentDocumentService.getStudentDocumentsSummary(
        orgId,
        student.student_id,
        student.application_id,
      );
      return res.json({ success: true, data });
    } catch (error: any) {
      if (error instanceof StudentError) {
        return res.status(error.statusCode).json({ error: error.message, code: error.code });
      }
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }

  static async uploadStudentDocument(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const userId = extractUserId(req);
      const { id } = req.params;
      const documentTypeId = String(req.body?.document_type_id || '').trim();
      if (!documentTypeId) {
        return res.status(400).json({ error: 'document_type_id is required' });
      }
      const student = await prisma.students.findFirst({
        where: { student_id: id, org_id: orgId },
        select: { application_id: true },
      });
      if (!student) {
        return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
      }
      const data = await StudentDocumentService.uploadStudentDocument(
        orgId,
        student.application_id,
        userId,
        documentTypeId,
        (req as any).file,
      );
      return res.status(201).json({ success: true, data });
    } catch (error: any) {
      if (error instanceof StudentError) {
        return res.status(error.statusCode).json({ error: error.message, code: error.code });
      }
      return res
        .status(error.statusCode || 500)
        .json({ error: error.message || 'Internal server error' });
    }
  }

  static async getSignedUrl(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const { id, documentId } = req.params;
      const student = await prisma.students.findFirst({
        where: { student_id: id, org_id: orgId },
        select: { application_id: true },
      });
      if (!student) {
        return res.status(404).json({ error: 'Student not found', code: 'STUDENT_NOT_FOUND' });
      }
      const data = await StudentDocumentService.getStudentDocumentSignedUrl(
        orgId,
        student.application_id,
        documentId,
      );
      return res.json({ success: true, data });
    } catch (error: any) {
      if (error instanceof StudentError) {
        return res.status(error.statusCode).json({ error: error.message, code: error.code });
      }
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }

  static async verifyDocument(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const userId = extractUserId(req);
      const { documentId } = req.params;
      const parsed = verifyStudentDocumentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.format(),
        });
      }
      const result = await AdmissionDocumentService.verifyDocument(
        documentId,
        userId,
        {
          verify_status: parsed.data.verify_status,
          verification_remarks: parsed.data.verification_remarks || undefined,
        } as any,
        orgId,
        req.context?.user || (req as any).user,
      );
      const safeResult =
        result && typeof result === 'object' && 'file_size' in result
          ? {
              ...result,
              file_size:
                (result as any).file_size !== null && (result as any).file_size !== undefined
                  ? Number((result as any).file_size)
                  : null,
            }
          : result;
      return res.json({ success: true, data: safeResult });
    } catch (error: any) {
      return res
        .status(error.statusCode || 500)
        .json({ error: error.message || 'Internal server error', code: error.code });
    }
  }

  static async listDocumentTypes(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const items = await StudentDocumentService.listDocumentTypes(orgId);
      return res.json({ success: true, data: items });
    } catch (error: any) {
      return res.status(error.statusCode || 500).json({ error: error.message });
    }
  }

  static async createDocumentType(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const userId = extractUserId(req);
      const parsed = createDocumentTypeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const created = await StudentDocumentService.createDocumentType(orgId, userId, parsed.data);
      return res.status(201).json({ success: true, data: created });
    } catch (error: any) {
      if (error instanceof StudentError) {
        return res.status(error.statusCode).json({ error: error.message, code: error.code });
      }
      return res.status(500).json({ error: error.message });
    }
  }

  static async updateDocumentType(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const userId = extractUserId(req);
      const { typeId } = req.params;
      const parsed = updateDocumentTypeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Validation failed', details: parsed.error.format() });
      }
      const updated = await StudentDocumentService.updateDocumentType(
        orgId,
        typeId,
        userId,
        parsed.data,
      );
      return res.json({ success: true, data: updated });
    } catch (error: any) {
      if (error instanceof StudentError) {
        return res.status(error.statusCode).json({ error: error.message, code: error.code });
      }
      return res.status(500).json({ error: error.message });
    }
  }
}
