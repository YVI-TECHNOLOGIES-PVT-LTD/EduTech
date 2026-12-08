import prisma from '../../../lib/prismaClient';
import { SectionRepository, FindAllSectionsOptions } from '../repositories/section.repository';
import { AcademicYearGradeRepository } from '../repositories/academic-year-grade.repository';
import { AcademicValidator } from '../validators/academic.validator';
import {
  SectionNotFoundError,
  AcademicYearGradeNotFoundError,
  DuplicateSectionError,
  StaffNotFoundError,
  InactiveStaffError,
  ConflictOperationError,
} from '../errors/academic.errors';
import { CreateSectionDto } from '../dto/request/create-section.dto';
import { BulkCreateSectionsDto } from '../dto/request/bulk-create-sections.dto';
import { UpdateSectionDto } from '../dto/request/update-section.dto';
import { SectionResponseDto } from '../dto/response/section.response.dto';
import { AcademicMapper } from '../mappers/academic.mapper';
import { AcademicEvents, AcademicEventType } from '../events/academic.events';
import { generateNextSectionNames } from '../utils/section-sequence.util';
import { AcademicValidationError } from '../errors/academic.errors';
import { logger } from '../../../utils/logger';

const db: any = prisma;

export class SectionService {
  private static async validateActiveStaff(orgId: string, staffId: string): Promise<void> {
    const staffMember = await db.staff.findFirst({
      where: { staff_id: staffId, org_id: orgId },
      include: {
        users_staff_user_idTousers: {
          select: { status: true },
        },
      },
    });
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
  }

  static async createSection(
    orgId: string,
    dto: CreateSectionDto,
    performedBy?: string | null,
  ): Promise<SectionResponseDto> {
    AcademicValidator.validateCreateSection(dto);

    const parentMapping = await AcademicYearGradeRepository.findById(
      orgId,
      dto.academic_year_grade_id,
    );
    if (!parentMapping) {
      throw new AcademicYearGradeNotFoundError(dto.academic_year_grade_id);
    }

    const existing = await SectionRepository.findByName(
      orgId,
      dto.academic_year_grade_id,
      dto.section_name,
    );
    if (existing) {
      throw new DuplicateSectionError(dto.section_name);
    }

    if (dto.class_teacher_id) {
      await SectionService.validateActiveStaff(orgId, dto.class_teacher_id);
    }

    const section = await SectionRepository.create(orgId, dto, performedBy);

    logger.info(
      `Section created: ${section.section_id} (${section.section_name}) in org ${orgId}`,
      {
        sectionId: section.section_id,
        name: section.section_name,
        orgId,
        performedBy,
      },
    );

    await AcademicEvents.publish(AcademicEventType.SECTION_CREATED, {
      entityId: section.section_id,
      name: section.section_name,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return AcademicMapper.toSectionResponseDto(section);
  }

  static async getNextSectionNames(
    orgId: string,
    academicYearGradeId: string,
    count = 1,
  ): Promise<{ next_names: string[]; existing_names: string[] }> {
    const parentMapping = await AcademicYearGradeRepository.findById(orgId, academicYearGradeId);
    if (!parentMapping) {
      throw new AcademicYearGradeNotFoundError(academicYearGradeId);
    }

    const safeCount = Math.min(Math.max(1, Number(count) || 1), 50);
    const existingSections = await SectionRepository.findByAcademicYearGrade(
      orgId,
      academicYearGradeId,
    );
    const existingNames = existingSections.map((s: any) => s.section_name);
    const nextNames = generateNextSectionNames(existingNames, safeCount);

    return {
      next_names: nextNames,
      existing_names: existingNames,
    };
  }

  static async bulkCreateSections(
    orgId: string,
    dto: BulkCreateSectionsDto,
    performedBy?: string | null,
  ): Promise<{ created_count: number; sections: SectionResponseDto[] }> {
    if (!dto.academic_year_grade_id) {
      throw new AcademicValidationError('Academic year grade ID is required');
    }
    const count = Number(dto.count);
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      throw new AcademicValidationError('Number of sections must be between 1 and 50');
    }
    if (dto.capacity !== undefined && dto.capacity !== null && dto.capacity <= 0) {
      throw new AcademicValidationError('Section capacity must be greater than 0');
    }

    const parentMapping = await AcademicYearGradeRepository.findById(
      orgId,
      dto.academic_year_grade_id,
    );
    if (!parentMapping) {
      throw new AcademicYearGradeNotFoundError(dto.academic_year_grade_id);
    }

    const runInTx = async (tx: any) => {
      if (typeof tx.$queryRawUnsafe === 'function') {
        await tx.$queryRawUnsafe(
          'SELECT academic_year_grade_id FROM public.academic_year_grades WHERE academic_year_grade_id = $1::uuid FOR UPDATE',
          dto.academic_year_grade_id,
        );
      }

      const existingSections = await tx.sections.findMany({
        where: { academic_year_grade_id: dto.academic_year_grade_id },
        select: { section_name: true },
      });
      const existingNames: string[] = existingSections.map((s: any) => s.section_name);
      const existingUpper = new Set(existingNames.map((n) => n.trim().toUpperCase()));

      let targetNames: string[];
      if (dto.section_names && dto.section_names.length > 0) {
        if (dto.section_names.length !== count) {
          throw new AcademicValidationError(
            `Expected ${count} section names, but received ${dto.section_names.length}`,
          );
        }
        const seen = new Set<string>();
        targetNames = dto.section_names.map((raw) => {
          const trimmed = raw.trim();
          if (!trimmed || trimmed.length > 10) {
            throw new AcademicValidationError(
              `Section name '${raw}' must be between 1 and 10 characters`,
            );
          }
          const upper = trimmed.toUpperCase();
          if (seen.has(upper)) {
            throw new DuplicateSectionError(trimmed);
          }
          if (existingUpper.has(upper)) {
            throw new DuplicateSectionError(trimmed);
          }
          seen.add(upper);
          return trimmed;
        });
      } else {
        targetNames = generateNextSectionNames(existingNames, count);
      }

      const createdRecords: any[] = [];
      for (const name of targetNames) {
        const created = await tx.sections.create({
          data: {
            academic_year_grade_id: dto.academic_year_grade_id,
            section_name: name,
            capacity: dto.capacity ?? undefined,
            is_active: dto.is_active !== undefined ? dto.is_active : true,
            created_by: performedBy || undefined,
          },
          include: {
            academic_year_grades: {
              include: { grades: true, academic_years: true },
            },
            staff: {
              include: {
                users_staff_user_idTousers: true,
                designations: true,
              },
            },
            _count: {
              select: {
                student_enrollments: { where: { status: 'active' } },
              },
            },
          },
        });
        createdRecords.push(created);
      }
      return createdRecords;
    };

    const createdSections =
      typeof db.$transaction === 'function' ? await db.$transaction(runInTx) : await runInTx(db);

    const mapped = createdSections.map(AcademicMapper.toSectionResponseDto);

    logger.info(
      `Bulk created ${mapped.length} section(s) [${mapped.map((s: SectionResponseDto) => s.section_name).join(', ')}] in org ${orgId}`,
      {
        academicYearGradeId: dto.academic_year_grade_id,
        count: mapped.length,
        orgId,
        performedBy,
      },
    );

    for (const sec of mapped) {
      await AcademicEvents.publish(AcademicEventType.SECTION_CREATED, {
        entityId: sec.section_id,
        name: sec.section_name,
        performedBy: performedBy ? String(performedBy) : undefined,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      created_count: mapped.length,
      sections: mapped,
    };
  }

  static async getSectionById(orgId: string, id: string): Promise<SectionResponseDto> {
    const section = await SectionRepository.findById(orgId, id);
    if (!section) {
      throw new SectionNotFoundError(id);
    }
    return AcademicMapper.toSectionResponseDto(section);
  }

  static async getAllSections(orgId: string, options: FindAllSectionsOptions = {}) {
    const result = await SectionRepository.findAll(orgId, options);
    return {
      items: result.items.map(AcademicMapper.toSectionResponseDto),
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
    };
  }

  static async updateSection(
    orgId: string,
    id: string,
    dto: UpdateSectionDto,
    performedBy?: string | null,
  ): Promise<SectionResponseDto> {
    const existing = await SectionRepository.findById(orgId, id);
    if (!existing) {
      throw new SectionNotFoundError(id);
    }

    if (dto.section_name && dto.section_name !== existing.section_name) {
      const duplicate = await SectionRepository.findByName(
        orgId,
        existing.academic_year_grade_id,
        dto.section_name,
      );
      if (duplicate && duplicate.section_id !== id) {
        throw new DuplicateSectionError(dto.section_name);
      }
    }

    if (dto.class_teacher_id) {
      await SectionService.validateActiveStaff(orgId, dto.class_teacher_id);
    }

    const updated = await SectionRepository.update(orgId, id, dto, performedBy);

    logger.info(`Section updated: ${id} in org ${orgId}`, {
      sectionId: id,
      orgId,
      performedBy,
    });

    await AcademicEvents.publish(AcademicEventType.SECTION_UPDATED, {
      entityId: id,
      name: updated.section_name,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return AcademicMapper.toSectionResponseDto(updated);
  }

  static async assignClassTeacher(
    orgId: string,
    sectionId: string,
    staffId: string | null,
    performedBy?: string | null,
  ): Promise<SectionResponseDto> {
    const existing = await SectionRepository.findById(orgId, sectionId);
    if (!existing) {
      throw new SectionNotFoundError(sectionId);
    }

    if (staffId) {
      await SectionService.validateActiveStaff(orgId, staffId);
    }

    const updated = await SectionRepository.assignClassTeacher(
      orgId,
      sectionId,
      staffId,
      performedBy,
    );

    logger.info(`Class teacher assigned to section ${sectionId}: ${staffId} in org ${orgId}`, {
      sectionId,
      staffId,
      orgId,
      performedBy,
    });

    await AcademicEvents.publish(AcademicEventType.SECTION_UPDATED, {
      entityId: sectionId,
      name: updated.section_name,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return AcademicMapper.toSectionResponseDto(updated);
  }

  static async getSectionsByAcademicYearGrade(
    orgId: string,
    academicYearGradeId: string,
  ): Promise<SectionResponseDto[]> {
    const parentMapping = await AcademicYearGradeRepository.findById(orgId, academicYearGradeId);
    if (!parentMapping) {
      throw new AcademicYearGradeNotFoundError(academicYearGradeId);
    }

    const sections = await SectionRepository.findByAcademicYearGrade(orgId, academicYearGradeId);
    return sections.map(AcademicMapper.toSectionResponseDto);
  }

  static async deleteSection(orgId: string, id: string): Promise<void> {
    const existing = await SectionRepository.findById(orgId, id);
    if (!existing) {
      throw new SectionNotFoundError(id);
    }

    if (typeof SectionRepository.countDependencies === 'function') {
      const deps = await SectionRepository.countDependencies(id);
      const blockers: string[] = [];
      if (deps.enrollments > 0) blockers.push(`${deps.enrollments} student enrollment(s)`);
      if (deps.timetableEntries > 0) blockers.push(`${deps.timetableEntries} timetable entry(ies)`);
      if (deps.classroomSessions > 0) {
        blockers.push(`${deps.classroomSessions} attendance/classroom session(s)`);
      }
      if (deps.facultyAssignments > 0) {
        blockers.push(`${deps.facultyAssignments} subject teacher assignment(s)`);
      }
      if (deps.assessments > 0) blockers.push(`${deps.assessments} assessment(s)`);

      if (blockers.length > 0) {
        throw new ConflictOperationError(
          `Cannot delete section '${existing.section_name}' because it has ${blockers.join(', ')}. Deactivate the section instead.`,
        );
      }
    } else {
      const enrollmentCount = await SectionRepository.countStudentEnrollments(id);
      if (enrollmentCount > 0) {
        throw new ConflictOperationError(
          `Cannot delete section '${existing.section_name}' because ${enrollmentCount} active student enrollment(s) exist in it. Deactivate the section instead.`,
        );
      }
    }

    await SectionRepository.delete(orgId, id);

    logger.info(`Section deleted: ${id} in org ${orgId}`, {
      sectionId: id,
      orgId,
    });
  }
}
