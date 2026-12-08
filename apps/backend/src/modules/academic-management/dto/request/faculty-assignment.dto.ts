import { z } from 'zod';

export const listFacultyAssignmentsSchema = z.object({
  academic_year_id: z.string().uuid('Invalid academic_year_id').optional(),
  grade_id: z.string().uuid('Invalid grade_id').optional(),
  academic_year_grade_id: z.string().uuid('Invalid academic_year_grade_id').optional(),
  section_id: z.string().uuid('Invalid section_id').optional(),
  subject_id: z.string().uuid('Invalid subject_id').optional(),
  staff_id: z.string().uuid('Invalid staff_id').optional(),
  status: z.enum(['all', 'assigned', 'pending', 'conflict']).optional().default('all'),
  search: z.string().trim().max(100).optional(),
});

export type ListFacultyAssignmentsDto = z.infer<typeof listFacultyAssignmentsSchema>;

export const assignSubjectTeacherSchema = z.object({
  section_id: z.string().uuid('Invalid section_id'),
  academic_year_grade_subject_id: z.string().uuid('Invalid academic_year_grade_subject_id'),
  staff_id: z.string().uuid('Invalid staff_id'),
  assignment_role: z.enum(['primary', 'co_teacher']).optional().default('primary'),
  is_qualification_override: z.boolean().optional().default(false),
  override_reason: z.string().trim().max(500).optional().nullable(),
  effective_from: z.string().trim().optional(),
  replace_existing: z.boolean().optional().default(true),
});

export type AssignSubjectTeacherDto = z.infer<typeof assignSubjectTeacherSchema>;

export const updateSubjectTeacherSchema = z.object({
  staff_id: z.string().uuid('Invalid staff_id').optional(),
  assignment_role: z.enum(['primary', 'co_teacher']).optional(),
  is_qualification_override: z.boolean().optional(),
  override_reason: z.string().trim().max(500).optional().nullable(),
  effective_from: z.string().trim().optional(),
  effective_to: z.string().trim().optional().nullable(),
  is_active: z.boolean().optional(),
});

export type UpdateSubjectTeacherDto = z.infer<typeof updateSubjectTeacherSchema>;

export const bulkClassTeacherItemSchema = z.object({
  section_id: z.string().uuid('Invalid section_id'),
  staff_id: z.string().uuid('Invalid staff_id').nullable(),
});

export const bulkSubjectTeacherItemSchema = z.object({
  section_id: z.string().uuid('Invalid section_id'),
  academic_year_grade_subject_id: z.string().uuid('Invalid academic_year_grade_subject_id'),
  staff_id: z.string().uuid('Invalid staff_id').nullable(),
  assignment_role: z.enum(['primary', 'co_teacher']).optional().default('primary'),
  is_qualification_override: z.boolean().optional().default(false),
  override_reason: z.string().trim().max(500).optional().nullable(),
});

export const bulkAssignTeachersSchema = z.object({
  academic_year_id: z.string().uuid('Invalid academic_year_id'),
  confirm_overwrite: z.boolean().optional().default(true),
  class_teacher_assignments: z.array(bulkClassTeacherItemSchema).optional().default([]),
  subject_teacher_assignments: z.array(bulkSubjectTeacherItemSchema).optional().default([]),
});

export type BulkAssignTeachersDto = z.infer<typeof bulkAssignTeachersSchema>;

export const mapGradeSubjectSchema = z.object({
  subject_id: z.string().uuid('Invalid subject_id'),
  subject_requirement: z
    .enum(['mandatory', 'optional', 'elective'])
    .optional()
    .default('mandatory'),
  weekly_periods: z.coerce.number().int().min(1).max(60).optional().nullable(),
  theory_periods: z.coerce.number().int().min(0).max(60).optional().nullable(),
  practical_periods: z.coerce.number().int().min(0).max(60).optional().nullable(),
});

export type MapGradeSubjectDto = z.infer<typeof mapGradeSubjectSchema>;

export const bulkMapGradeSubjectsSchema = z.object({
  target_academic_year_grade_ids: z
    .array(z.string().uuid('Invalid academic_year_grade_id'))
    .min(1, 'Select at least one target grade')
    .max(50),
  subject_ids: z
    .array(z.string().uuid('Invalid subject_id'))
    .min(1, 'Select at least one subject')
    .max(50),
  mode: z.enum(['add_missing', 'replace']).optional().default('add_missing'),
  confirm_replace: z.boolean().optional().default(false),
  subject_requirement: z
    .enum(['mandatory', 'optional', 'elective'])
    .optional()
    .default('mandatory'),
  weekly_periods: z.coerce.number().int().min(1).max(60).optional().nullable(),
});

export type BulkMapGradeSubjectsDto = z.infer<typeof bulkMapGradeSubjectsSchema>;

export const copyGradeSubjectsSchema = z.object({
  target_academic_year_grade_ids: z
    .array(z.string().uuid('Invalid academic_year_grade_id'))
    .min(1, 'Select at least one target grade')
    .max(50),
  mode: z.enum(['add_missing', 'replace']).optional().default('add_missing'),
  confirm_replace: z.boolean().optional().default(false),
});

export type CopyGradeSubjectsDto = z.infer<typeof copyGradeSubjectsSchema>;
