import { Request, Response } from 'express';
import { z } from 'zod';
import { ClassroomDirectoryService } from '../services/classroom-directory.service';
import { AcademicError } from '../errors/academic.errors';
import { ResponseHelper } from '../utils/response.helper';
import { PERMISSIONS } from '../../../rbac/permissions';

const directoryQuerySchema = z.object({
  academicYearId: z.string().uuid().optional(),
  gradeId: z.string().uuid().optional(),
  sectionId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
});

const sectionStudentsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const uuidSchema = z.string().uuid();

function extractOrgId(req: Request): string {
  const orgId =
    req.context?.user?.org_id || req.context?.user?.school_id || (req as any).tenantOrgId;
  if (!orgId) {
    throw new AcademicError('Tenant context is required', 401, 'UNAUTHORIZED');
  }
  return orgId;
}

function handleError(res: Response, error: any) {
  if (error instanceof AcademicError) {
    return ResponseHelper.sendError(
      res,
      error.message,
      error.statusCode,
      error.code,
      error.details,
    );
  }
  return ResponseHelper.sendError(
    res,
    error?.message || 'Internal server error',
    500,
    'INTERNAL_ERROR',
  );
}

export class ClassroomDirectoryController {
  static async getDirectory(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const parsed = directoryQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Invalid directory query parameters',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }

      const data = await ClassroomDirectoryService.getDirectory(orgId, parsed.data);
      return ResponseHelper.sendSuccess(res, data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async getSectionDetail(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const idParsed = uuidSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        return ResponseHelper.sendError(res, 'Invalid section UUID', 400, 'VALIDATION_FAILED');
      }

      const userPermissions = req.context?.user?.permissions || [];
      const userRoles = (req.context?.user?.roles || []).map((r) => r.toUpperCase());
      const canViewContact =
        userPermissions.includes(PERMISSIONS.STAFF_PROFILE_MANAGE) ||
        userPermissions.includes(PERMISSIONS.ADMIN_DASHBOARD_VIEW) ||
        userRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'SYSTEM_ADMIN', 'PRINCIPAL'].includes(r));

      const data = await ClassroomDirectoryService.getSectionDetail(orgId, idParsed.data, {
        canViewContact,
      });
      return ResponseHelper.sendSuccess(res, data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }

  static async getSectionStudents(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const idParsed = uuidSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        return ResponseHelper.sendError(res, 'Invalid section UUID', 400, 'VALIDATION_FAILED');
      }

      const queryParsed = sectionStudentsQuerySchema.safeParse(req.query);
      if (!queryParsed.success) {
        return ResponseHelper.sendError(
          res,
          'Invalid pagination or search parameters',
          400,
          'VALIDATION_FAILED',
          queryParsed.error.format(),
        );
      }

      const data = await ClassroomDirectoryService.getSectionStudents(
        orgId,
        idParsed.data,
        queryParsed.data,
      );
      return ResponseHelper.sendSuccess(res, data);
    } catch (error: any) {
      return handleError(res, error);
    }
  }
}
