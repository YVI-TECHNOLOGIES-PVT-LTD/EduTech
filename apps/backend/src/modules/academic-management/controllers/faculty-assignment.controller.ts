import { Request, Response } from 'express';
import {
  assignSubjectTeacherSchema,
  bulkAssignTeachersSchema,
  bulkMapGradeSubjectsSchema,
  copyGradeSubjectsSchema,
  listFacultyAssignmentsSchema,
  mapGradeSubjectSchema,
  updateSubjectTeacherSchema,
} from '../dto/request/faculty-assignment.dto';
import { AcademicError } from '../errors/academic.errors';
import { FacultyAssignmentService } from '../services/faculty-assignment.service';
import { ResponseHelper } from '../utils/response.helper';

function extractOrgId(req: Request): string {
  const orgId =
    req.context?.user?.org_id || req.context?.user?.school_id || (req as any).tenantOrgId;
  if (!orgId) {
    throw new AcademicError('Tenant context is required', 401, 'UNAUTHORIZED');
  }
  return orgId;
}

function extractUserId(req: Request): string | null {
  return req.context?.user?.id || (req as any).user?.user_id || (req as any).user?.id || null;
}

function handleControllerError(res: Response, error: any) {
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
    error.message || 'Internal server error',
    500,
    'INTERNAL_ERROR',
  );
}

export class FacultyAssignmentController {
  static async listMatrix(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const parsed = listFacultyAssignmentsSchema.safeParse(req.query);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Invalid query parameters',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }
      const result = await FacultyAssignmentService.getAssignmentMatrix(orgId, parsed.data);
      return ResponseHelper.sendSuccess(res, result);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async listEligibleTeachers(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const teachers = await FacultyAssignmentService.getEligibleTeachers(orgId, search);
      return ResponseHelper.sendSuccess(res, teachers);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async assignSubjectTeacher(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const parsed = assignSubjectTeacherSchema.safeParse(req.body);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Validation failed',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.assignSubjectTeacher(
        orgId,
        parsed.data,
        userId,
      );
      return ResponseHelper.sendSuccess(res, result, undefined, 201);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async updateSubjectTeacher(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const { id } = req.params;
      const parsed = updateSubjectTeacherSchema.safeParse(req.body);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Validation failed',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.updateSubjectTeacher(
        orgId,
        id,
        parsed.data,
        userId,
      );
      return ResponseHelper.sendSuccess(res, result);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async removeSubjectTeacher(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const { id } = req.params;
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.removeSubjectTeacher(orgId, id, userId);
      return ResponseHelper.sendSuccess(res, result);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async bulkSave(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const parsed = bulkAssignTeachersSchema.safeParse(req.body);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Validation failed',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.bulkSaveAssignments(orgId, parsed.data, userId);
      return ResponseHelper.sendSuccess(res, result);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async cleanupDuplicates(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const academicYearId = req.body?.academic_year_id;
      if (!academicYearId || typeof academicYearId !== 'string') {
        return ResponseHelper.sendError(
          res,
          'academic_year_id is required',
          400,
          'VALIDATION_FAILED',
        );
      }
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.cleanupDuplicateAssignments(
        orgId,
        academicYearId,
        userId,
      );
      return ResponseHelper.sendSuccess(res, result);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async mapGradeSubject(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const { academicYearGradeId } = req.params;
      const parsed = mapGradeSubjectSchema.safeParse(req.body);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Validation failed',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.mapGradeSubject(
        orgId,
        academicYearGradeId,
        parsed.data,
        userId,
      );
      return ResponseHelper.sendSuccess(res, result, undefined, 201);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async bulkMapGradeSubjects(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const parsed = bulkMapGradeSubjectsSchema.safeParse(req.body);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Validation failed',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.bulkMapGradeSubjects(
        orgId,
        parsed.data,
        userId,
      );
      return ResponseHelper.sendSuccess(res, result, undefined, 201);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async copyGradeSubjects(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const { academicYearGradeId } = req.params;
      const parsed = copyGradeSubjectsSchema.safeParse(req.body);
      if (!parsed.success) {
        return ResponseHelper.sendError(
          res,
          'Validation failed',
          400,
          'VALIDATION_FAILED',
          parsed.error.format(),
        );
      }
      const userId = extractUserId(req);
      const result = await FacultyAssignmentService.copyGradeSubjects(
        orgId,
        academicYearGradeId,
        parsed.data,
        userId,
      );
      return ResponseHelper.sendSuccess(res, result, undefined, 201);
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }

  static async removeGradeSubject(req: Request, res: Response) {
    try {
      const orgId = extractOrgId(req);
      const { academicYearGradeId, aygsId } = req.params;
      const userId = extractUserId(req);
      await FacultyAssignmentService.removeGradeSubject(orgId, academicYearGradeId, aygsId, userId);
      return ResponseHelper.sendSuccess(res, { message: 'Subject removed from grade offering' });
    } catch (error: any) {
      return handleControllerError(res, error);
    }
  }
}
