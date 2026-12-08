import prisma from '../../../lib/prismaClient';
import {
  AcademicError,
  AcademicYearNotFoundError,
  ConflictOperationError,
  InactiveStaffError,
  SectionNotFoundError,
  StaffNotFoundError,
  AcademicValidationError,
} from '../errors/academic.errors';
import {
  AssignSubjectTeacherDto,
  BulkAssignTeachersDto,
  BulkMapGradeSubjectsDto,
  CopyGradeSubjectsDto,
  ListFacultyAssignmentsDto,
  MapGradeSubjectDto,
  UpdateSubjectTeacherDto,
} from '../dto/request/faculty-assignment.dto';
import { FacultyAssignmentRepository } from '../repositories/faculty-assignment.repository';
import { SectionService } from './section.service';
import { AcademicEvents, AcademicEventType } from '../events/academic.events';
import { logger } from '../../../utils/logger';

function formatStaffSummary(st: any) {
  if (!st) return null;
  const u = st.users_staff_user_idTousers;
  return {
    staff_id: st.staff_id,
    employee_code: st.employee_code,
    full_name: `${u?.first_name || ''} ${u?.last_name || ''}`.trim() || st.employee_code,
    email: u?.email || null,
    is_active: st.is_active,
    user_status: u?.status || 'active',
    designation_name: st.designations?.designation_name || null,
    is_teaching_role: st.designations?.is_teaching_role ?? false,
    is_inactive_or_suspended: !st.is_active || (u?.status && u.status !== 'active'),
  };
}

export class FacultyAssignmentService {
  private static clampDateToAcademicYear(targetDate: Date, startDate: Date, endDate: Date): Date {
    if (targetDate < startDate) return startDate;
    if (targetDate > endDate) return endDate;
    return targetDate;
  }

  private static async resolveQualificationMetadata(
    tx: any,
    staffId: string,
    subjectId: string,
    dto: { is_qualification_override?: boolean; override_reason?: string | null },
    performedBy?: string | null,
  ) {
    const verifiedQual = await tx.staff_subject_qualifications.findFirst({
      where: {
        staff_id: staffId,
        subject_id: subjectId,
        is_active: true,
        is_verified: true,
      },
      select: { staff_subject_qualification_id: true },
    });

    if (verifiedQual && !dto.is_qualification_override) {
      return {
        is_qualification_override: false,
        override_reason: null,
        override_approved_by: null,
        override_approved_at: null,
      };
    }

    // DB constraint chk_faculty_assignment_override requires non-empty reason + approver + timestamp
    const approverId = performedBy || null;
    if (!approverId) {
      throw new AcademicValidationError(
        'Authenticated user ID is required to approve a qualification override assignment',
      );
    }

    return {
      is_qualification_override: true,
      override_reason:
        dto.override_reason && dto.override_reason.trim().length > 0
          ? dto.override_reason.trim()
          : 'Assigned by Admin via Academic Setup',
      override_approved_by: approverId,
      override_approved_at: new Date(),
    };
  }

  private static async assertNotLockedByPublishedTimetable(tx: any, assignmentId: string) {
    const lockedEntry = await tx.timetable_entries.findFirst({
      where: {
        faculty_assignment_id: assignmentId,
        timetable_versions: {
          status: { in: ['published', 'archived'] },
        },
      },
      select: { timetable_entry_id: true },
    });
    if (lockedEntry) {
      throw new ConflictOperationError(
        'Cannot replace or remove this teacher because the assignment is used in a published or archived timetable.',
      );
    }
  }

  private static async validateEligibleStaff(orgId: string, staffId: string) {
    const staffMember = await FacultyAssignmentRepository.findActiveStaffScoped(orgId, staffId);
    if (!staffMember) {
      throw new StaffNotFoundError(staffId);
    }
    if (
      !staffMember.is_active ||
      (staffMember.users_staff_user_idTousers &&
        staffMember.users_staff_user_idTousers.status !== 'active')
    ) {
      throw new InactiveStaffError(staffId);
    }
    return staffMember;
  }

  static async getAssignmentMatrix(orgId: string, filters: ListFacultyAssignmentsDto) {
    const academicYear = await FacultyAssignmentRepository.resolveAcademicYear(
      orgId,
      filters.academic_year_id,
    );
    if (!academicYear) {
      return {
        academic_year: null,
        overview: {
          total_grades: 0,
          total_sections: 0,
          sections_with_class_teacher: 0,
          sections_without_class_teacher: 0,
          total_subjects_requiring_allocation: 0,
          completed_subject_assignments: 0,
          pending_subject_assignments: 0,
          conflicting_assignments: 0,
        },
        data_quality: {
          grades_without_sections: [],
          grades_without_subjects: [],
          inactive_teacher_assignments: [],
          duplicate_primary_assignments: [],
        },
        grade_offerings: [],
        sections: [],
      };
    }

    const yearGrades = await FacultyAssignmentRepository.getAssignmentMatrixData(
      orgId,
      academicYear.academic_year_id,
      filters,
    );

    const gradesWithoutSections: Array<{ academic_year_grade_id: string; grade_name: string }> = [];
    const gradesWithoutSubjects: Array<{ academic_year_grade_id: string; grade_name: string }> = [];
    const inactiveTeacherAssignments: Array<{
      type: 'class_teacher' | 'subject_teacher';
      section_id: string;
      label: string;
      staff_name: string;
    }> = [];
    const duplicatePrimaryAssignments: Array<{
      section_id: string;
      academic_year_grade_subject_id: string;
      label: string;
      count: number;
    }> = [];

    let totalSections = 0;
    let sectionsWithClassTeacher = 0;
    let totalSubjectsRequiringAllocation = 0;
    let completedSubjectAssignments = 0;
    let pendingSubjectAssignments = 0;

    const searchLower = filters.search?.trim().toLowerCase() || '';
    const sectionRows: any[] = [];
    const gradeOfferings: any[] = [];

    for (const yg of yearGrades) {
      const gradeName = yg.grades?.grade_name || 'Grade';
      gradeOfferings.push({
        academic_year_grade_id: yg.academic_year_grade_id,
        grade_id: yg.grade_id,
        grade_name: gradeName,
        grade_code: yg.grades?.grade_code || '',
        sections_count: (yg.sections || []).length,
        subjects: (yg.academic_year_grade_subjects || []).map((aygs: any) => ({
          academic_year_grade_subject_id: aygs.academic_year_grade_subject_id,
          subject_id: aygs.subject_id,
          subject_name: aygs.subjects?.subject_name || '',
          subject_code: aygs.subjects?.subject_code || '',
          subject_requirement: aygs.subject_requirement,
          weekly_periods: aygs.weekly_periods,
        })),
      });
      if (!yg.sections || yg.sections.length === 0) {
        gradesWithoutSections.push({
          academic_year_grade_id: yg.academic_year_grade_id,
          grade_name: gradeName,
        });
      }
      if (!yg.academic_year_grade_subjects || yg.academic_year_grade_subjects.length === 0) {
        gradesWithoutSubjects.push({
          academic_year_grade_id: yg.academic_year_grade_id,
          grade_name: gradeName,
        });
      }

      for (const sec of yg.sections || []) {
        totalSections += 1;
        const classTeacher = formatStaffSummary(sec.staff);
        if (sec.class_teacher_id && classTeacher) {
          sectionsWithClassTeacher += 1;
          if (classTeacher.is_inactive_or_suspended) {
            inactiveTeacherAssignments.push({
              type: 'class_teacher',
              section_id: sec.section_id,
              label: `${gradeName} - ${sec.section_name}`,
              staff_name: classTeacher.full_name,
            });
          }
        }

        const assignmentsByAygs = new Map<string, any[]>();
        for (const a of sec.section_subject_faculty_assignments || []) {
          const list = assignmentsByAygs.get(a.academic_year_grade_subject_id) || [];
          list.push(a);
          assignmentsByAygs.set(a.academic_year_grade_subject_id, list);
        }

        const subjectRows: any[] = [];
        for (const aygs of yg.academic_year_grade_subjects || []) {
          totalSubjectsRequiringAllocation += 1;
          const activeList = assignmentsByAygs.get(aygs.academic_year_grade_subject_id) || [];
          const primaryList = activeList.filter((a) => a.assignment_role === 'primary');

          if (primaryList.length > 1) {
            duplicatePrimaryAssignments.push({
              section_id: sec.section_id,
              academic_year_grade_subject_id: aygs.academic_year_grade_subject_id,
              label: `${gradeName} - ${sec.section_name} (${aygs.subjects?.subject_name || 'Subject'})`,
              count: primaryList.length,
            });
          }

          const mappedAssignments = activeList.map((a) => {
            const teacher = formatStaffSummary(a.staff);
            if (teacher?.is_inactive_or_suspended) {
              inactiveTeacherAssignments.push({
                type: 'subject_teacher',
                section_id: sec.section_id,
                label: `${gradeName} - ${sec.section_name} (${aygs.subjects?.subject_name || 'Subject'})`,
                staff_name: teacher.full_name,
              });
            }
            return {
              faculty_assignment_id: a.faculty_assignment_id,
              staff_id: a.staff_id,
              assignment_role: a.assignment_role,
              is_qualification_override: a.is_qualification_override,
              override_reason: a.override_reason,
              effective_from: a.effective_from,
              teacher,
            };
          });

          const primaryAssignment =
            mappedAssignments.find((a) => a.assignment_role === 'primary') ||
            mappedAssignments[0] ||
            null;

          const hasInactive = mappedAssignments.some((a) => a.teacher?.is_inactive_or_suspended);
          const hasDuplicate = primaryList.length > 1;
          const rowStatus =
            hasDuplicate || hasInactive ? 'conflict' : primaryAssignment ? 'assigned' : 'pending';

          if (primaryAssignment) {
            completedSubjectAssignments += 1;
          } else {
            pendingSubjectAssignments += 1;
          }

          subjectRows.push({
            academic_year_grade_subject_id: aygs.academic_year_grade_subject_id,
            subject_id: aygs.subject_id,
            subject_name: aygs.subjects?.subject_name || '',
            subject_code: aygs.subjects?.subject_code || '',
            subject_is_active: aygs.subjects?.is_active ?? true,
            subject_requirement: aygs.subject_requirement,
            weekly_periods: aygs.weekly_periods,
            status: rowStatus,
            primary_assignment: primaryAssignment,
            assignments: mappedAssignments,
          });
        }

        // Apply optional filters for returned sectionRows (after computing full KPI totals)
        let filteredSubjects = subjectRows;
        if (filters.staff_id) {
          const matchClassTeacher = sec.class_teacher_id === filters.staff_id;
          if (!matchClassTeacher) {
            filteredSubjects = filteredSubjects.filter((sr) =>
              sr.assignments.some((a: any) => a.staff_id === filters.staff_id),
            );
          }
        }
        if (filters.status && filters.status !== 'all') {
          filteredSubjects = filteredSubjects.filter((sr) => sr.status === filters.status);
        }
        if (searchLower) {
          const secMatches =
            gradeName.toLowerCase().includes(searchLower) ||
            sec.section_name.toLowerCase().includes(searchLower) ||
            (classTeacher?.full_name || '').toLowerCase().includes(searchLower);
          if (!secMatches) {
            filteredSubjects = filteredSubjects.filter(
              (sr) =>
                sr.subject_name.toLowerCase().includes(searchLower) ||
                sr.subject_code.toLowerCase().includes(searchLower) ||
                sr.assignments.some((a: any) =>
                  (a.teacher?.full_name || '').toLowerCase().includes(searchLower),
                ),
            );
          }
        }

        const shouldIncludeSection =
          (!filters.staff_id && filters.status === 'all' && !searchLower) ||
          (filters.status === 'pending' && !sec.class_teacher_id) ||
          (filters.status === 'conflict' && classTeacher?.is_inactive_or_suspended) ||
          (filters.staff_id && sec.class_teacher_id === filters.staff_id) ||
          filteredSubjects.length > 0;

        if (shouldIncludeSection) {
          sectionRows.push({
            section_id: sec.section_id,
            section_name: sec.section_name,
            academic_year_grade_id: yg.academic_year_grade_id,
            grade_id: yg.grade_id,
            grade_name: gradeName,
            grade_code: yg.grades?.grade_code || '',
            room_no: sec.room_no,
            capacity: sec.capacity,
            class_teacher_id: sec.class_teacher_id,
            class_teacher: classTeacher,
            subjects: filteredSubjects,
          });
        }
      }
    }

    return {
      academic_year: academicYear,
      overview: {
        total_grades: yearGrades.length,
        total_sections: totalSections,
        sections_with_class_teacher: sectionsWithClassTeacher,
        sections_without_class_teacher: totalSections - sectionsWithClassTeacher,
        total_subjects_requiring_allocation: totalSubjectsRequiringAllocation,
        completed_subject_assignments: completedSubjectAssignments,
        pending_subject_assignments: pendingSubjectAssignments,
        conflicting_assignments:
          inactiveTeacherAssignments.length + duplicatePrimaryAssignments.length,
      },
      data_quality: {
        grades_without_sections: gradesWithoutSections,
        grades_without_subjects: gradesWithoutSubjects,
        inactive_teacher_assignments: inactiveTeacherAssignments,
        duplicate_primary_assignments: duplicatePrimaryAssignments,
      },
      grade_offerings: gradeOfferings,
      sections: sectionRows,
    };
  }

  static async getEligibleTeachers(orgId: string, search?: string) {
    return FacultyAssignmentRepository.getEligibleTeachers(orgId, search);
  }

  static async assignSubjectTeacher(
    orgId: string,
    dto: AssignSubjectTeacherDto,
    performedBy?: string | null,
  ) {
    const [section, aygs] = await Promise.all([
      FacultyAssignmentRepository.findSectionScoped(orgId, dto.section_id),
      FacultyAssignmentRepository.findYearGradeSubjectScoped(
        orgId,
        dto.academic_year_grade_subject_id,
      ),
    ]);

    if (!section) {
      throw new SectionNotFoundError(dto.section_id);
    }
    if (!aygs || !aygs.is_active || !aygs.subjects?.is_active) {
      throw new AcademicValidationError('Subject mapping is missing or inactive for this grade');
    }
    if (section.academic_year_grade_id !== aygs.academic_year_grade_id) {
      throw new AcademicValidationError(
        'Subject mapping does not belong to the selected section grade and academic year',
      );
    }

    await FacultyAssignmentService.validateEligibleStaff(orgId, dto.staff_id);

    const ayStart = section.academic_year_grades.academic_years.start_date;
    const ayEnd = section.academic_year_grades.academic_years.end_date;
    const requestedFrom = dto.effective_from ? new Date(dto.effective_from) : new Date();
    const effectiveFrom = FacultyAssignmentService.clampDateToAcademicYear(
      requestedFrom,
      ayStart,
      ayEnd,
    );
    const role = dto.assignment_role || 'primary';

    const created = await prisma.$transaction(async (tx) => {
      const existingSameStaff = await tx.section_subject_faculty_assignments.findFirst({
        where: {
          section_id: dto.section_id,
          academic_year_grade_subject_id: dto.academic_year_grade_subject_id,
          staff_id: dto.staff_id,
          assignment_role: role,
          is_active: true,
        },
      });
      if (existingSameStaff) {
        return existingSameStaff;
      }

      if (role === 'primary') {
        const existingPrimary = await tx.section_subject_faculty_assignments.findMany({
          where: {
            section_id: dto.section_id,
            academic_year_grade_subject_id: dto.academic_year_grade_subject_id,
            assignment_role: 'primary',
            is_active: true,
          },
        });
        if (existingPrimary.length > 0 && dto.replace_existing === false) {
          throw new ConflictOperationError(
            'An active primary subject teacher is already assigned to this section subject',
          );
        }
        for (const prev of existingPrimary) {
          await FacultyAssignmentService.assertNotLockedByPublishedTimetable(
            tx,
            prev.faculty_assignment_id,
          );
          const clampedEnd = FacultyAssignmentService.clampDateToAcademicYear(
            new Date(),
            prev.effective_from,
            ayEnd,
          );
          await tx.section_subject_faculty_assignments.update({
            where: { faculty_assignment_id: prev.faculty_assignment_id },
            data: {
              is_active: false,
              effective_to: clampedEnd,
              updated_by: performedBy || null,
              updated_at: new Date(),
            },
          });
        }
      }

      const qualMeta = await FacultyAssignmentService.resolveQualificationMetadata(
        tx,
        dto.staff_id,
        aygs.subject_id,
        dto,
        performedBy,
      );

      return tx.section_subject_faculty_assignments.create({
        data: {
          section_id: dto.section_id,
          academic_year_grade_subject_id: dto.academic_year_grade_subject_id,
          staff_id: dto.staff_id,
          assignment_role: role,
          ...qualMeta,
          effective_from: effectiveFrom,
          is_active: true,
          created_by: performedBy || null,
          updated_by: performedBy || null,
        },
        include: {
          staff: {
            include: {
              users_staff_user_idTousers: {
                select: { first_name: true, last_name: true, email: true, status: true },
              },
              designations: { select: { designation_name: true, is_teaching_role: true } },
            },
          },
        },
      });
    });

    logger.info(
      `Subject teacher assigned: section=${dto.section_id}, aygs=${dto.academic_year_grade_subject_id}, staff=${dto.staff_id}`,
      { orgId, performedBy },
    );

    await AcademicEvents.publish(AcademicEventType.SECTION_UPDATED, {
      entityId: dto.section_id,
      name: aygs.subjects?.subject_name,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return {
      ...created,
      teacher: formatStaffSummary((created as any).staff),
    };
  }

  static async updateSubjectTeacher(
    orgId: string,
    assignmentId: string,
    dto: UpdateSubjectTeacherDto,
    performedBy?: string | null,
  ) {
    const existing = await FacultyAssignmentRepository.findAssignmentByIdScoped(
      orgId,
      assignmentId,
    );
    if (!existing) {
      throw new AcademicError('Faculty assignment not found', 404, 'ASSIGNMENT_NOT_FOUND');
    }

    if (dto.staff_id) {
      await FacultyAssignmentService.validateEligibleStaff(orgId, dto.staff_id);
    }

    // If changing staff_id and existing row is referenced by timetable/classroom/activities,
    // deactivate old row and create new assignment cleanly so composite FKs & history stay intact.
    if (dto.staff_id && dto.staff_id !== existing.staff_id) {
      return FacultyAssignmentService.assignSubjectTeacher(
        orgId,
        {
          section_id: existing.section_id,
          academic_year_grade_subject_id: existing.academic_year_grade_subject_id,
          staff_id: dto.staff_id,
          assignment_role: dto.assignment_role || (existing.assignment_role as any),
          is_qualification_override:
            dto.is_qualification_override ?? existing.is_qualification_override,
          override_reason: dto.override_reason ?? existing.override_reason,
          effective_from: dto.effective_from,
          replace_existing: true,
        },
        performedBy,
      );
    }

    const updated = await prisma.section_subject_faculty_assignments.update({
      where: { faculty_assignment_id: assignmentId },
      data: {
        assignment_role: dto.assignment_role,
        is_qualification_override: dto.is_qualification_override,
        override_reason: dto.override_reason,
        effective_from: dto.effective_from ? new Date(dto.effective_from) : undefined,
        effective_to:
          dto.effective_to === null
            ? null
            : dto.effective_to
              ? new Date(dto.effective_to)
              : undefined,
        is_active: dto.is_active,
        updated_by: performedBy || null,
        updated_at: new Date(),
      },
      include: {
        staff: {
          include: {
            users_staff_user_idTousers: {
              select: { first_name: true, last_name: true, email: true, status: true },
            },
            designations: { select: { designation_name: true, is_teaching_role: true } },
          },
        },
      },
    });

    return {
      ...updated,
      teacher: formatStaffSummary((updated as any).staff),
    };
  }

  static async removeSubjectTeacher(
    orgId: string,
    assignmentId: string,
    performedBy?: string | null,
  ) {
    const existing = await FacultyAssignmentRepository.findAssignmentByIdScoped(
      orgId,
      assignmentId,
    );
    if (!existing) {
      throw new AcademicError('Faculty assignment not found', 404, 'ASSIGNMENT_NOT_FOUND');
    }

    const ayEnd = existing.sections.academic_year_grades.academic_years.end_date;
    const clampedEnd = FacultyAssignmentService.clampDateToAcademicYear(
      new Date(),
      existing.effective_from,
      ayEnd,
    );

    const deactivated = await prisma.$transaction(async (tx) => {
      await FacultyAssignmentService.assertNotLockedByPublishedTimetable(tx, assignmentId);
      return tx.section_subject_faculty_assignments.update({
        where: { faculty_assignment_id: assignmentId },
        data: {
          is_active: false,
          effective_to: clampedEnd,
          updated_by: performedBy || null,
          updated_at: new Date(),
        },
      });
    });

    logger.info(`Subject teacher assignment deactivated: ${assignmentId}`, {
      orgId,
      performedBy,
    });

    return {
      faculty_assignment_id: deactivated.faculty_assignment_id,
      is_active: deactivated.is_active,
      effective_to: deactivated.effective_to,
    };
  }

  static async bulkSaveAssignments(
    orgId: string,
    dto: BulkAssignTeachersDto,
    performedBy?: string | null,
  ) {
    const academicYear = await FacultyAssignmentRepository.resolveAcademicYear(
      orgId,
      dto.academic_year_id,
    );
    if (!academicYear) {
      throw new AcademicYearNotFoundError(dto.academic_year_id);
    }

    const rowErrors: Array<{ type: string; index: number; message: string }> = [];

    // 1. Validate every row upfront before opening transaction
    const staffIds = new Set<string>();
    dto.class_teacher_assignments.forEach((item) => {
      if (item.staff_id) staffIds.add(item.staff_id);
    });
    dto.subject_teacher_assignments.forEach((item) => {
      if (item.staff_id) staffIds.add(item.staff_id);
    });

    const staffMap = new Map<string, any>();
    if (staffIds.size > 0) {
      const staffRows = await prisma.staff.findMany({
        where: { org_id: orgId, staff_id: { in: Array.from(staffIds) } },
        include: { users_staff_user_idTousers: { select: { status: true } } },
      });
      for (const s of staffRows) {
        staffMap.set(s.staff_id, s);
      }
    }

    const sectionIds = new Set<string>([
      ...dto.class_teacher_assignments.map((c) => c.section_id),
      ...dto.subject_teacher_assignments.map((s) => s.section_id),
    ]);
    const sectionMap = new Map<string, any>();
    if (sectionIds.size > 0) {
      const sectionRows = await prisma.sections.findMany({
        where: {
          section_id: { in: Array.from(sectionIds) },
          academic_year_grades: { academic_years: { org_id: orgId } },
        },
        include: { academic_year_grades: true },
      });
      for (const sec of sectionRows) {
        sectionMap.set(sec.section_id, sec);
      }
    }

    const aygsIds = new Set<string>(
      dto.subject_teacher_assignments.map((s) => s.academic_year_grade_subject_id),
    );
    const aygsMap = new Map<string, any>();
    if (aygsIds.size > 0) {
      const aygsRows = await prisma.academic_year_grade_subjects.findMany({
        where: {
          academic_year_grade_subject_id: { in: Array.from(aygsIds) },
          academic_year_grades: { academic_years: { org_id: orgId } },
        },
      });
      for (const a of aygsRows) {
        aygsMap.set(a.academic_year_grade_subject_id, a);
      }
    }

    const seenPrimaryKeys = new Set<string>();

    dto.class_teacher_assignments.forEach((item, index) => {
      const sec = sectionMap.get(item.section_id);
      if (!sec) {
        rowErrors.push({
          type: 'class_teacher',
          index,
          message: 'Section not found in organization',
        });
      } else if (sec.academic_year_grades?.academic_year_id !== dto.academic_year_id) {
        rowErrors.push({
          type: 'class_teacher',
          index,
          message: 'Section does not belong to selected academic year',
        });
      }
      if (item.staff_id) {
        const st = staffMap.get(item.staff_id);
        if (!st) {
          rowErrors.push({
            type: 'class_teacher',
            index,
            message: 'Staff not found in organization',
          });
        } else if (!st.is_active || st.users_staff_user_idTousers?.status !== 'active') {
          rowErrors.push({ type: 'class_teacher', index, message: 'Selected teacher is inactive' });
        }
      }
    });

    dto.subject_teacher_assignments.forEach((item, index) => {
      const sec = sectionMap.get(item.section_id);
      const aygs = aygsMap.get(item.academic_year_grade_subject_id);
      if (!sec) {
        rowErrors.push({
          type: 'subject_teacher',
          index,
          message: 'Section not found in organization',
        });
      } else if (sec.academic_year_grades?.academic_year_id !== dto.academic_year_id) {
        rowErrors.push({
          type: 'subject_teacher',
          index,
          message: 'Section does not belong to selected academic year',
        });
      }
      if (!aygs || !aygs.is_active) {
        rowErrors.push({
          type: 'subject_teacher',
          index,
          message: 'Subject mapping not found or inactive',
        });
      } else if (sec && sec.academic_year_grade_id !== aygs.academic_year_grade_id) {
        rowErrors.push({
          type: 'subject_teacher',
          index,
          message: 'Subject mapping does not match section grade',
        });
      }

      if (item.staff_id) {
        const st = staffMap.get(item.staff_id);
        if (!st) {
          rowErrors.push({
            type: 'subject_teacher',
            index,
            message: 'Staff not found in organization',
          });
        } else if (!st.is_active || st.users_staff_user_idTousers?.status !== 'active') {
          rowErrors.push({
            type: 'subject_teacher',
            index,
            message: 'Selected teacher is inactive',
          });
        }
      }

      const key = `${item.section_id}:${item.academic_year_grade_subject_id}:${item.assignment_role || 'primary'}`;
      if (item.assignment_role === 'primary' && seenPrimaryKeys.has(key)) {
        rowErrors.push({
          type: 'subject_teacher',
          index,
          message: 'Duplicate primary subject teacher assignment in batch',
        });
      }
      seenPrimaryKeys.add(key);
    });

    if (rowErrors.length > 0) {
      throw new AcademicError(
        `Bulk validation failed for ${rowErrors.length} row(s)`,
        400,
        'BULK_VALIDATION_FAILED',
        { rowErrors },
      );
    }

    // 2. Atomic transactional execution
    const summary = await prisma.$transaction(async (tx) => {
      let classTeachersUpdated = 0;
      let subjectTeachersUpdated = 0;

      for (const ct of dto.class_teacher_assignments) {
        await tx.sections.update({
          where: { section_id: ct.section_id },
          data: {
            class_teacher_id: ct.staff_id,
            updated_by: performedBy || null,
            updated_at: new Date(),
          },
        });
        classTeachersUpdated += 1;
      }

      for (const stItem of dto.subject_teacher_assignments) {
        const role = stItem.assignment_role || 'primary';
        const sec = sectionMap.get(stItem.section_id);
        const aygs = aygsMap.get(stItem.academic_year_grade_subject_id);
        const clampedFrom = FacultyAssignmentService.clampDateToAcademicYear(
          new Date(),
          academicYear.start_date,
          academicYear.end_date,
        );

        if (role === 'primary') {
          const existingPrimaries = await tx.section_subject_faculty_assignments.findMany({
            where: {
              section_id: stItem.section_id,
              academic_year_grade_subject_id: stItem.academic_year_grade_subject_id,
              assignment_role: 'primary',
              is_active: true,
            },
          });
          for (const prev of existingPrimaries) {
            await FacultyAssignmentService.assertNotLockedByPublishedTimetable(
              tx,
              prev.faculty_assignment_id,
            );
            const clampedEnd = FacultyAssignmentService.clampDateToAcademicYear(
              new Date(),
              prev.effective_from,
              academicYear.end_date,
            );
            await tx.section_subject_faculty_assignments.update({
              where: { faculty_assignment_id: prev.faculty_assignment_id },
              data: {
                is_active: false,
                effective_to: clampedEnd,
                updated_by: performedBy || null,
                updated_at: new Date(),
              },
            });
          }
        }

        if (stItem.staff_id) {
          const qualMeta = await FacultyAssignmentService.resolveQualificationMetadata(
            tx,
            stItem.staff_id,
            aygs.subject_id,
            stItem,
            performedBy,
          );
          await tx.section_subject_faculty_assignments.create({
            data: {
              section_id: stItem.section_id,
              academic_year_grade_subject_id: stItem.academic_year_grade_subject_id,
              staff_id: stItem.staff_id,
              assignment_role: role,
              ...qualMeta,
              effective_from: clampedFrom,
              is_active: true,
              created_by: performedBy || null,
              updated_by: performedBy || null,
            },
          });
        }
        subjectTeachersUpdated += 1;
      }

      return { classTeachersUpdated, subjectTeachersUpdated };
    });

    return summary;
  }

  /**
   * Safely deactivate duplicate active primary subject assignments (preserving latest/timetable-used).
   */
  static async cleanupDuplicateAssignments(
    orgId: string,
    academicYearId: string,
    performedBy?: string | null,
  ) {
    const activePrimaries = await prisma.section_subject_faculty_assignments.findMany({
      where: {
        is_active: true,
        assignment_role: 'primary',
        sections: {
          academic_year_grades: {
            academic_year_id: academicYearId,
            academic_years: { org_id: orgId },
          },
        },
      },
      include: {
        _count: {
          select: { timetable_entries: true, classroom_sessions: true, learning_activities: true },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    const groups = new Map<string, typeof activePrimaries>();
    for (const row of activePrimaries) {
      const k = `${row.section_id}:${row.academic_year_grade_subject_id}`;
      const list = groups.get(k) || [];
      list.push(row);
      groups.set(k, list);
    }

    const toDeactivate: string[] = [];
    for (const [, list] of groups.entries()) {
      if (list.length <= 1) continue;
      // Keep the one with most downstream references, or most recent
      const sorted = [...list].sort((a, b) => {
        const refsA =
          a._count.timetable_entries + a._count.classroom_sessions + a._count.learning_activities;
        const refsB =
          b._count.timetable_entries + b._count.classroom_sessions + b._count.learning_activities;
        if (refsB !== refsA) return refsB - refsA;
        return b.created_at.getTime() - a.created_at.getTime();
      });
      for (let i = 1; i < sorted.length; i++) {
        toDeactivate.push(sorted[i].faculty_assignment_id);
      }
    }

    if (toDeactivate.length > 0) {
      await prisma.section_subject_faculty_assignments.updateMany({
        where: { faculty_assignment_id: { in: toDeactivate } },
        data: {
          is_active: false,
          effective_to: new Date(),
          updated_by: performedBy || null,
          updated_at: new Date(),
        },
      });
    }

    return { deactivated_count: toDeactivate.length };
  }

  static async mapGradeSubject(
    orgId: string,
    academicYearGradeId: string,
    dto: MapGradeSubjectDto,
    performedBy?: string | null,
  ) {
    const [ayg, subject] = await Promise.all([
      prisma.academic_year_grades.findFirst({
        where: {
          academic_year_grade_id: academicYearGradeId,
          academic_years: { org_id: orgId },
        },
      }),
      prisma.subjects.findFirst({
        where: {
          subject_id: dto.subject_id,
          org_id: orgId,
          is_active: true,
        },
      }),
    ]);

    if (!ayg) {
      throw new AcademicError('Academic year grade mapping not found', 404, 'YEAR_GRADE_NOT_FOUND');
    }
    if (!subject) {
      throw new AcademicError('Subject not found or inactive', 404, 'SUBJECT_NOT_FOUND');
    }

    const existing = await prisma.academic_year_grade_subjects.findUnique({
      where: {
        academic_year_grade_id_subject_id: {
          academic_year_grade_id: academicYearGradeId,
          subject_id: dto.subject_id,
        },
      },
    });

    if (existing) {
      if (existing.is_active) {
        throw new ConflictOperationError('Subject is already mapped to this grade');
      }
      return prisma.academic_year_grade_subjects.update({
        where: { academic_year_grade_subject_id: existing.academic_year_grade_subject_id },
        data: {
          is_active: true,
          subject_requirement: dto.subject_requirement,
          weekly_periods: dto.weekly_periods ?? existing.weekly_periods,
          theory_periods: dto.theory_periods ?? existing.theory_periods,
          practical_periods: dto.practical_periods ?? existing.practical_periods,
          updated_by: performedBy || null,
          updated_at: new Date(),
        },
        include: { subjects: true },
      });
    }

    return prisma.academic_year_grade_subjects.create({
      data: {
        academic_year_grade_id: academicYearGradeId,
        subject_id: dto.subject_id,
        subject_requirement: dto.subject_requirement,
        weekly_periods: dto.weekly_periods ?? null,
        theory_periods: dto.theory_periods ?? null,
        practical_periods: dto.practical_periods ?? null,
        is_active: true,
        created_by: performedBy || null,
        updated_by: performedBy || null,
      },
      include: { subjects: true },
    });
  }

  private static async applySubjectsToTargetsTx(
    tx: any,
    orgId: string,
    targetGradeIds: string[],
    subjectConfigs: Array<{
      subject_id: string;
      subject_requirement?: 'mandatory' | 'optional' | 'elective';
      weekly_periods?: number | null;
      theory_periods?: number | null;
      practical_periods?: number | null;
    }>,
    mode: 'add_missing' | 'replace',
    confirmReplace: boolean,
    performedBy?: string | null,
  ) {
    if (mode === 'replace' && !confirmReplace) {
      throw new AcademicValidationError(
        'Replacing existing subjects requires explicit confirmation (confirm_replace: true)',
      );
    }

    const uniqueTargets = Array.from(new Set(targetGradeIds));
    const uniqueSubjectIds = Array.from(new Set(subjectConfigs.map((s) => s.subject_id)));

    const [validTargets, validSubjects] = await Promise.all([
      tx.academic_year_grades.findMany({
        where: {
          academic_year_grade_id: { in: uniqueTargets },
          academic_years: { org_id: orgId },
        },
        select: { academic_year_grade_id: true },
      }),
      tx.subjects.findMany({
        where: {
          subject_id: { in: uniqueSubjectIds },
          org_id: orgId,
          is_active: true,
        },
        select: { subject_id: true },
      }),
    ]);

    if (validTargets.length !== uniqueTargets.length) {
      throw new AcademicError(
        'One or more target academic year grades were not found in this organization',
        404,
        'YEAR_GRADE_NOT_FOUND',
      );
    }
    if (validSubjects.length !== uniqueSubjectIds.length) {
      throw new AcademicError(
        'One or more selected subjects were not found or are inactive',
        404,
        'SUBJECT_NOT_FOUND',
      );
    }

    const subjectSet = new Set(uniqueSubjectIds);
    let addedCount = 0;
    let reactivatedCount = 0;
    let skippedExistingCount = 0;
    let removedCount = 0;

    for (const targetGradeId of uniqueTargets) {
      const existingRows = await tx.academic_year_grade_subjects.findMany({
        where: { academic_year_grade_id: targetGradeId },
        select: {
          academic_year_grade_subject_id: true,
          subject_id: true,
          is_active: true,
        },
      });
      const existingBySubject = new Map<string, any>(
        existingRows.map((r: any) => [r.subject_id, r]),
      );

      for (const cfg of subjectConfigs) {
        const existing = existingBySubject.get(cfg.subject_id);
        if (existing) {
          if (existing.is_active) {
            skippedExistingCount += 1;
          } else {
            await tx.academic_year_grade_subjects.update({
              where: {
                academic_year_grade_subject_id: existing.academic_year_grade_subject_id,
              },
              data: {
                is_active: true,
                subject_requirement: cfg.subject_requirement || 'mandatory',
                weekly_periods: cfg.weekly_periods ?? null,
                theory_periods: cfg.theory_periods ?? null,
                practical_periods: cfg.practical_periods ?? null,
                updated_by: performedBy || null,
                updated_at: new Date(),
              },
            });
            reactivatedCount += 1;
          }
        } else {
          await tx.academic_year_grade_subjects.create({
            data: {
              academic_year_grade_id: targetGradeId,
              subject_id: cfg.subject_id,
              subject_requirement: cfg.subject_requirement || 'mandatory',
              weekly_periods: cfg.weekly_periods ?? null,
              theory_periods: cfg.theory_periods ?? null,
              practical_periods: cfg.practical_periods ?? null,
              is_active: true,
              created_by: performedBy || null,
              updated_by: performedBy || null,
            },
          });
          addedCount += 1;
        }
      }

      if (mode === 'replace') {
        const toRemove = existingRows.filter(
          (r: any) => r.is_active && !subjectSet.has(r.subject_id),
        );
        for (const rem of toRemove) {
          const [activeAssigns, timetableRefs] = await Promise.all([
            tx.section_subject_faculty_assignments.count({
              where: {
                academic_year_grade_subject_id: rem.academic_year_grade_subject_id,
                is_active: true,
              },
            }),
            tx.timetable_entries.count({
              where: {
                academic_year_grade_subject_id: rem.academic_year_grade_subject_id,
              },
            }),
          ]);
          if (activeAssigns > 0 || timetableRefs > 0) {
            throw new ConflictOperationError(
              'Cannot replace/remove a subject that has active teacher assignments or timetable entries. Remove those links first.',
            );
          }
          await tx.academic_year_grade_subjects.update({
            where: { academic_year_grade_subject_id: rem.academic_year_grade_subject_id },
            data: {
              is_active: false,
              updated_by: performedBy || null,
              updated_at: new Date(),
            },
          });
          removedCount += 1;
        }
      }
    }

    return {
      target_count: uniqueTargets.length,
      added_count: addedCount,
      reactivated_count: reactivatedCount,
      skipped_existing_count: skippedExistingCount,
      removed_count: removedCount,
    };
  }

  static async bulkMapGradeSubjects(
    orgId: string,
    dto: BulkMapGradeSubjectsDto,
    performedBy?: string | null,
  ) {
    const configs = Array.from(new Set(dto.subject_ids)).map((subject_id) => ({
      subject_id,
      subject_requirement: dto.subject_requirement,
      weekly_periods: dto.weekly_periods ?? null,
    }));

    return prisma.$transaction((tx: any) =>
      FacultyAssignmentService.applySubjectsToTargetsTx(
        tx,
        orgId,
        dto.target_academic_year_grade_ids,
        configs,
        dto.mode,
        dto.confirm_replace,
        performedBy,
      ),
    );
  }

  static async copyGradeSubjects(
    orgId: string,
    sourceAcademicYearGradeId: string,
    dto: CopyGradeSubjectsDto,
    performedBy?: string | null,
  ) {
    const sourceGrade = await prisma.academic_year_grades.findFirst({
      where: {
        academic_year_grade_id: sourceAcademicYearGradeId,
        academic_years: { org_id: orgId },
      },
      include: {
        academic_year_grade_subjects: {
          where: { is_active: true },
        },
      },
    });
    if (!sourceGrade) {
      throw new AcademicError('Source academic year grade not found', 404, 'YEAR_GRADE_NOT_FOUND');
    }
    if (!sourceGrade.academic_year_grade_subjects?.length) {
      throw new AcademicValidationError('Source grade has no active subjects to copy');
    }

    const configs = sourceGrade.academic_year_grade_subjects.map((s: any) => ({
      subject_id: s.subject_id,
      subject_requirement: s.subject_requirement,
      weekly_periods: s.weekly_periods,
      theory_periods: s.theory_periods,
      practical_periods: s.practical_periods,
    }));

    return prisma.$transaction((tx: any) =>
      FacultyAssignmentService.applySubjectsToTargetsTx(
        tx,
        orgId,
        dto.target_academic_year_grade_ids,
        configs,
        dto.mode,
        dto.confirm_replace,
        performedBy,
      ),
    );
  }

  static async removeGradeSubject(
    orgId: string,
    academicYearGradeId: string,
    aygsId: string,
    performedBy?: string | null,
  ) {
    const mapping = await prisma.academic_year_grade_subjects.findFirst({
      where: {
        academic_year_grade_subject_id: aygsId,
        academic_year_grade_id: academicYearGradeId,
        academic_year_grades: {
          academic_years: { org_id: orgId },
        },
      },
    });
    if (!mapping) {
      throw new AcademicError('Grade subject mapping not found', 404, 'GRADE_SUBJECT_NOT_FOUND');
    }

    const [activeAssigns, timetableRefs, assessmentRefs] = await Promise.all([
      prisma.section_subject_faculty_assignments.count({
        where: { academic_year_grade_subject_id: aygsId, is_active: true },
      }),
      prisma.timetable_entries.count({
        where: { academic_year_grade_subject_id: aygsId },
      }),
      prisma.assessments.count({
        where: { academic_year_grade_subject_id: aygsId },
      }),
    ]);

    const blockers: string[] = [];
    if (activeAssigns > 0) blockers.push(`${activeAssigns} active teacher assignment(s)`);
    if (timetableRefs > 0) blockers.push(`${timetableRefs} timetable entry(ies)`);
    if (assessmentRefs > 0) blockers.push(`${assessmentRefs} assessment(s)`);
    if (blockers.length > 0) {
      throw new ConflictOperationError(
        `Cannot remove subject because it has ${blockers.join(', ')}.`,
      );
    }

    return prisma.academic_year_grade_subjects.update({
      where: { academic_year_grade_subject_id: aygsId },
      data: {
        is_active: false,
        updated_by: performedBy || null,
        updated_at: new Date(),
      },
    });
  }

  static async assignClassTeacher(
    orgId: string,
    sectionId: string,
    staffId: string | null,
    performedBy?: string | null,
  ) {
    return SectionService.assignClassTeacher(orgId, sectionId, staffId, performedBy);
  }
}
