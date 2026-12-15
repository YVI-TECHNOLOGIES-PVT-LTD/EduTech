import { enrollment_status } from '../constants/student.constants';
import { StudentRepository } from '../repositories/student.repository';
import { StudentSearchRepository } from '../repositories/student.search.repository';
import { StudentValidator } from '../validators/student.validator';
import {
  StudentNotFoundError,
  StudentValidationError,
  DuplicateAdmissionNumberError,
  DuplicateApplicationStudentError,
} from '../errors/student.errors';
import { CreateStudentDto } from '../dto/request/create-student.dto';
import { UpdateStudentDto } from '../dto/request/update-student.dto';
import { UpdateStudentStatusDto } from '../dto/request/update-status.dto';
import { SearchStudentDto } from '../dto/request/search-student.dto';
import { StudentMapper } from '../mappers/student.mapper';
import { StudentResponseDto, PaginatedResponse } from '../dto/response/student.response.dto';
import { StudentEvents, StudentEventType } from '../events/student.events';
import { logger } from '../../../utils/logger';
import { RollNumberService } from './roll-number.service';
import { StorageService } from '../../../services/storage.service';
import { UserAvatarRepository } from '../../user-management/repositories/user-avatar.repository';
import { UserAvatarService } from '../../user-management/services/user-avatar.service';

export class StudentService {
  static async createStudent(
    dto: CreateStudentDto,
    performedBy?: string | null,
  ): Promise<StudentResponseDto> {
    StudentValidator.validateCreate(dto);

    const existingApp = await StudentRepository.findByApplicationId(dto.application_id);
    if (existingApp) {
      throw new DuplicateApplicationStudentError(dto.application_id);
    }

    if (dto.admission_no) {
      const existingNo = await StudentRepository.findByAdmissionNo(dto.org_id, dto.admission_no);
      if (existingNo) {
        throw new DuplicateAdmissionNumberError(dto.admission_no);
      }
    }

    const student = await StudentRepository.create(dto);

    logger.info(`Student profile created: ${student.student_id} (${student.admission_no})`, {
      studentId: student.student_id,
      admissionNo: student.admission_no,
      applicationId: dto.application_id,
      performedBy,
    });

    // Post-commit event emission
    await StudentEvents.publish(StudentEventType.CREATED, {
      studentId: student.student_id,
      admissionNo: student.admission_no,
      applicationId: dto.application_id,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return StudentMapper.toResponseDto(student);
  }

  static async getStudentById(id: string): Promise<StudentResponseDto> {
    const student = await StudentRepository.findById(id);
    if (!student) {
      throw new StudentNotFoundError(id);
    }
    const rawStudentAvatar = (student as any).users_students_user_idTousers?.avatar_url || null;
    const photoUrl = await UserAvatarService.resolveStudentPhotoUrl({
      avatarPath: rawStudentAvatar,
      applicationId: student.application_id,
      studentId: student.student_id,
    });
    return StudentMapper.toResponseDto(student, photoUrl);
  }

  static async updateStudent(
    id: string,
    dto: UpdateStudentDto,
    performedBy?: string | null,
  ): Promise<StudentResponseDto> {
    const existing = await StudentRepository.findById(id);
    if (!existing) {
      throw new StudentNotFoundError(id);
    }

    if (dto.status && dto.status !== existing.status) {
      StudentValidator.validateStatusTransition(existing.status, dto.status);
    }

    const updated = await StudentRepository.update(id, dto);

    logger.info(`Student profile updated: ${id}`, { studentId: id, performedBy });

    // Post-commit event emission
    await StudentEvents.publish(StudentEventType.UPDATED, {
      studentId: id,
      admissionNo: existing.admission_no,
      previousStatus: existing.status,
      newStatus: updated.status,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return StudentMapper.toResponseDto(updated);
  }

  static async updateStatus(
    id: string,
    dto: UpdateStudentStatusDto,
    performedBy?: string | null,
  ): Promise<StudentResponseDto> {
    const existing = await StudentRepository.findById(id);
    if (!existing) {
      throw new StudentNotFoundError(id);
    }

    StudentValidator.validateStatusTransition(existing.status, dto.status);

    const updated = await StudentRepository.updateStatus(id, dto.status);

    logger.info(`Student status updated: ${id} (${existing.status} -> ${dto.status})`, {
      studentId: id,
      previousStatus: existing.status,
      newStatus: dto.status,
      performedBy,
    });

    // Post-commit event emission
    await StudentEvents.publish(StudentEventType.STATUS_CHANGED, {
      studentId: id,
      orgId: existing.org_id,
      admissionNo: existing.admission_no,
      previousStatus: existing.status,
      newStatus: dto.status,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return StudentMapper.toResponseDto(updated);
  }

  static async deleteStudent(
    id: string,
    performedBy?: string | null,
  ): Promise<{ success: boolean }> {
    const existing = await StudentRepository.findById(id);
    if (!existing) {
      throw new StudentNotFoundError(id);
    }

    await StudentRepository.delete(id);

    logger.info(`Student profile deleted: ${id}`, { studentId: id, performedBy });

    // Post-commit event emission
    await StudentEvents.publish(StudentEventType.DELETED, {
      studentId: id,
      admissionNo: existing.admission_no,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return { success: true };
  }

  static async searchStudents(
    params: SearchStudentDto,
  ): Promise<PaginatedResponse<StudentResponseDto>> {
    const result = await StudentSearchRepository.search(params);

    return {
      data: result.items.map(StudentMapper.toResponseDto),
      meta: {
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: result.totalPages,
        hasNextPage: result.hasNextPage,
        hasPrevPage: result.hasPrevPage,
      },
    };
  }

  static async getApprovedApplications(orgId?: string, search?: string) {
    const prisma = (await import('../../../lib/prismaClient')).default;
    const where: any = {
      status: { in: ['approved', 'enrolled'] },
    };
    if (orgId) {
      where.org_id = orgId;
    }
    if (search && search.trim() !== '') {
      const text = search.trim();
      where.OR = [
        { application_number: { contains: text, mode: 'insensitive' } },
        { leads: { student_first_name: { contains: text, mode: 'insensitive' } } },
        { leads: { student_last_name: { contains: text, mode: 'insensitive' } } },
        { leads: { contact_name: { contains: text, mode: 'insensitive' } } },
        { leads: { contact_phone: { contains: text, mode: 'insensitive' } } },
      ];
    }

    const applications = await prisma.admissions_applications.findMany({
      where,
      include: {
        leads: {
          include: {
            academic_year_grades: {
              include: {
                grades: true,
                sections: true,
              },
            },
          },
        },
        academic_years: true,
        admission_decisions: true,
        admission_fee_payments: true,
        students: {
          include: {
            student_enrollments: {
              include: {
                sections: true,
                academic_year_grades: {
                  include: { grades: true },
                },
              },
            },
            student_parents: {
              include: { parents: true },
            },
          },
        },
      },
      orderBy: { updated_at: 'desc' },
    });

    return applications.map((app: any) => {
      const isEnrolled = !!app.students;
      const isFeePaid =
        app.admission_fee_payments?.payment_status === 'paid' ||
        app.admission_fee_payments?.payment_status === 'waived';
      const isDecisionApproved = app.admission_decisions?.decision_status === 'approved';

      return {
        application_id: app.application_id,
        application_number: app.application_number,
        org_id: app.org_id,
        academic_year_id: app.academic_year_id,
        academic_year_name: app.academic_years?.academic_year_name,
        status: app.status,
        created_at: app.created_at,
        student_name:
          [app.leads?.student_first_name, app.leads?.student_last_name].filter(Boolean).join(' ') ||
          'Applicant',
        student_first_name: app.leads?.student_first_name || 'Applicant',
        student_last_name: app.leads?.student_last_name || '',
        contact_name: app.leads?.contact_name || '',
        contact_phone: app.leads?.contact_phone || '',
        contact_email: app.leads?.contact_email || '',
        contact_relationship: app.leads?.contact_relationship || 'guardian',
        grade_name: app.leads?.academic_year_grades?.grades?.grade_name || 'Grade N/A',
        academic_year_grade_id: app.leads?.academic_year_grade_id || '',
        available_sections: app.leads?.academic_year_grades?.sections || [],
        decision_status: app.admission_decisions?.decision_status || null,
        decision_date: app.admission_decisions?.decision_date || null,
        scholarship_percentage: app.admission_decisions?.scholarship_percentage
          ? Number(app.admission_decisions.scholarship_percentage)
          : null,
        offer_expiry_date: app.admission_decisions?.offer_expiry_date || null,
        payment_status: app.admission_fee_payments?.payment_status || 'pending',
        is_fee_paid: isFeePaid,
        is_decision_approved: isDecisionApproved,
        is_eligible_for_enrollment: isDecisionApproved && isFeePaid,
        is_enrolled: isEnrolled,
        student: app.students || null,
      };
    });
  }

  static async convertApplicationToStudent(
    applicationId: string,
    performedBy?: string | null,
    orgId?: string,
    body?: { section_id?: string; roll_number?: string; remarks?: string },
  ) {
    const prisma = (await import('../../../lib/prismaClient')).default;
    const isValidUuid = (val?: string | null): val is string =>
      typeof val === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

    const app = await prisma.admissions_applications.findUnique({
      where: { application_id: applicationId },
      include: {
        leads: {
          include: {
            academic_year_grades: {
              include: {
                sections: true,
                grades: true,
              },
            },
          },
        },
        admission_decisions: true,
        admission_fee_payments: true,
        students: {
          include: {
            student_enrollments: {
              include: { sections: true, academic_year_grades: { include: { grades: true } } },
            },
            student_parents: {
              include: { parents: true },
            },
          },
        },
      },
    });

    if (!app) {
      throw new StudentValidationError(`Application not found: ${applicationId}`);
    }

    if (orgId && app.org_id !== orgId) {
      throw new StudentValidationError(`Application not found: ${applicationId}`);
    }

    // IDEMPOTENCY CHECK: If already converted and enrolled in student_enrollments, return existing!
    if (
      app.students &&
      app.students.student_enrollments &&
      app.students.student_enrollments.length > 0
    ) {
      logger.info(
        `Application ${applicationId} is already enrolled. Returning existing student ${app.students.student_id}`,
      );
      const existingStudent = await StudentRepository.findById(app.students.student_id);
      return {
        success: true,
        is_existing: true,
        student: existingStudent || app.students,
        enrollment: app.students.student_enrollments[0],
      };
    }

    // GATING RULE 1: Admission Decision must exist and be 'approved'
    const decision = app.admission_decisions;
    if (!decision || decision.decision_status !== 'approved') {
      throw new StudentValidationError(
        `Application must have an approved admission decision before enrollment. Current decision status: ${decision?.decision_status || 'none'}`,
      );
    }

    // GATING RULE 2: First-Quarter Mock Payment & Offer Acceptance Gate (Mandatory Backend Gate)
    const { AdmissionOnboardingWorkflowService } =
      await import('../../admission-management/services/admission-onboarding-workflow.service');
    await AdmissionOnboardingWorkflowService.assertRegistrationGateSatisfied(applicationId);

    // GATING RULE 3: Resolve Academic Year Grade
    const aygId = app.leads?.academic_year_grade_id;
    if (!aygId) {
      throw new StudentValidationError(
        'Valid Academic Year and Grade configuration is required for student enrollment',
      );
    }

    // GATING RULE 4: Validate Section if provided
    if (body?.section_id && body.section_id.trim() !== '') {
      const section = await prisma.sections.findUnique({
        where: { section_id: body.section_id },
      });
      if (!section || section.academic_year_grade_id !== aygId || !section.is_active) {
        throw new StudentValidationError(
          "Selected section is invalid or does not belong to the applicant's academic year grade.",
        );
      }
    }

    const lead = app.leads;
    const studentFirstName = lead?.student_first_name || 'Student';
    const studentLastName = lead?.student_last_name || undefined;
    const dob = lead?.dob ? new Date(lead.dob) : undefined;
    const gender = lead?.gender || undefined;

    // Resolve or create Parent record
    const parentPhone = lead?.contact_phone || '0000000000';
    const parentEmail = lead?.contact_email || undefined;
    const parentName = lead?.contact_name || 'Parent';
    const authorUuid = isValidUuid(performedBy) ? performedBy : undefined;

    // Generate collision-checked admission_no
    const year = new Date().getFullYear();
    let count = await prisma.students.count({ where: { org_id: app.org_id } });
    let admissionNo = `ADM-${year}-${String(count + 1).padStart(5, '0')}`;
    let attempts = 0;
    while (attempts < 10) {
      const exists = await prisma.students.findFirst({
        where: { org_id: app.org_id, admission_no: admissionNo },
      });
      if (!exists) break;
      count += 1;
      admissionNo = `ADM-${year}-${String(count + 1).padStart(5, '0')}`;
      attempts += 1;
    }

    // ATOMIC PRISMA TRANSACTION for Parent + Student + Parent Link + Student Enrollment + Application & Lead Status
    const result = await prisma.$transaction(async (tx) => {
      // 0. Resolve or create Parent record atomically with Student & Enrollment
      // Priority:
      // 1) Explicit lead.parent_id (authoritative parent who initiated the application)
      // 2) Authenticated user_id (app.created_by or performedBy)
      // 3) Contact phone / email fallback
      let parent: any = null;
      if (lead?.parent_id) {
        parent = await tx.parents.findFirst({
          where: {
            parent_id: lead.parent_id,
            org_id: app.org_id,
          },
        });
      }

      if (!parent) {
        const candidateUserIds = Array.from(
          new Set([app.created_by, authorUuid].filter((v): v is string => isValidUuid(v))),
        );
        if (candidateUserIds.length > 0) {
          parent = await tx.parents.findFirst({
            where: {
              org_id: app.org_id,
              user_id: { in: candidateUserIds },
            },
          });
        }
      }

      if (!parent && parentPhone && parentPhone !== '0000000000') {
        const digits = parentPhone.replace(/\D/g, '');
        const phoneCandidates = Array.from(
          new Set([
            parentPhone,
            ...(digits.length === 10 ? [`+91${digits}`, digits] : []),
            ...(digits.length > 10 ? [digits, digits.slice(-10)] : []),
          ]),
        );
        parent = await tx.parents.findFirst({
          where: {
            org_id: app.org_id,
            phone: { in: phoneCandidates },
          },
        });
      }

      if (!parent && parentEmail) {
        parent = await tx.parents.findFirst({
          where: {
            org_id: app.org_id,
            email: { equals: parentEmail, mode: 'insensitive' },
          },
        });
      }

      if (!parent) {
        const nameParts = parentName.trim().split(' ');
        const pFirstName = nameParts[0] || 'Parent';
        const pLastName = nameParts.slice(1).join(' ') || undefined;

        parent = await tx.parents.create({
          data: {
            org_id: app.org_id,
            first_name: pFirstName,
            last_name: pLastName,
            phone: parentPhone,
            email: parentEmail,
            user_id: isValidUuid(app.created_by) ? app.created_by : undefined,
            created_by: authorUuid,
          },
        });
      }

      // 1. Create or resolve existing Student Master Record
      let student: any = app.students;
      if (!student) {
        student = await tx.students.create({
          data: {
            org_id: app.org_id,
            application_id: applicationId,
            admission_no: admissionNo,
            first_name: studentFirstName,
            last_name: studentLastName,
            dob,
            gender,
            admission_date: new Date(),
            status: 'active',
            created_by: authorUuid,
          },
        });
      }

      // 2. Link Parent Record in student_parents
      const relationshipEnum = lead?.contact_relationship || 'guardian';
      await tx.student_parents.upsert({
        where: {
          student_id_parent_id: {
            student_id: student.student_id,
            parent_id: parent.parent_id,
          },
        },
        update: {
          relationship: relationshipEnum as any,
          is_primary_contact: true,
          updated_at: new Date(),
        },
        create: {
          student_id: student.student_id,
          parent_id: parent.parent_id,
          relationship: relationshipEnum as any,
          is_primary_contact: true,
          created_by: authorUuid,
        },
      });

      // 3. Resolve Section (explicit or first active section with capacity) & Create/Reuse Enrollment
      let enrollment = await tx.student_enrollments.findFirst({
        where: {
          student_id: student.student_id,
          academic_year_grade_id: aygId,
        },
      });

      if (!enrollment) {
        let resolvedSectionId: string | undefined =
          body?.section_id && body.section_id.trim() !== '' ? body.section_id : undefined;

        if (!resolvedSectionId) {
          const activeSections = await tx.sections.findMany({
            where: { academic_year_grade_id: aygId, is_active: true },
            orderBy: { section_name: 'asc' },
            include: {
              _count: { select: { student_enrollments: { where: { status: 'active' } } } },
            },
          });
          const availableSection =
            activeSections.find((s) => s._count.student_enrollments < (s.capacity ?? 40)) ||
            activeSections[0];
          if (availableSection) {
            resolvedSectionId = availableSection.section_id;
          }
        }

        const resolvedRollNumber =
          body?.roll_number && body.roll_number.trim() !== ''
            ? body.roll_number.trim()
            : resolvedSectionId
              ? await RollNumberService.allocateNextRollNumberInTx(tx, resolvedSectionId)
              : undefined;

        enrollment = await tx.student_enrollments.create({
          data: {
            student_id: student.student_id,
            academic_year_grade_id: aygId,
            section_id: resolvedSectionId,
            roll_number: resolvedRollNumber,
            enrollment_date: new Date(),
            status: 'active',
            remarks: body?.remarks || 'Enrolled from approved application',
            created_by: authorUuid,
          },
        });
      }

      // 4. Update Application updated metadata
      await tx.admissions_applications.update({
        where: { application_id: applicationId },
        data: {
          updated_at: new Date(),
          updated_by: authorUuid,
        },
      });

      // 5. Update Lead Stage to 'enrolled' (and backfill parent_id if missing)
      if (app.lead_id) {
        await tx.leads.update({
          where: { lead_id: app.lead_id },
          data: {
            stage: 'enrolled',
            ...(lead && !lead.parent_id ? { parent_id: parent.parent_id } : {}),
            updated_at: new Date(),
            updated_by: authorUuid,
          },
        });
      }

      return { student, enrollment, parent };
    });

    // Activate Parent Onboarding state cleanly after verified student registration
    try {
      await AdmissionOnboardingWorkflowService.recordOnboardingActivated({
        applicationId,
        actorId: authorUuid || null,
        studentId: result.student.student_id,
        admissionNo: result.student.admission_no,
        parentId: result.parent?.parent_id || null,
        enrollmentId: result.enrollment?.enrollment_id || null,
      });
    } catch (onboardingErr: any) {
      logger.warn('Non-fatal error recording parent onboarding activation', {
        applicationId,
        error: onboardingErr?.message,
      });
    }

    // ADMISSION STUDENT PHOTOGRAPH COPYING (Post-Student Creation)
    const targetUserId = result.student?.user_id || null;
    if (targetUserId) {
      try {
        // Look up canonical document type for Student Photograph
        const photoType = await prisma.document_types.findFirst({
          where: {
            org_id: app.org_id,
            is_active: true,
            OR: [
              { document_name: { equals: "Student's Photo", mode: 'insensitive' } },
              { document_name: { equals: 'passport_photo', mode: 'insensitive' } },
              { document_name: { equals: 'Student Photo', mode: 'insensitive' } },
            ],
          },
          select: { document_type_id: true },
        });

        const photoDoc = photoType
          ? await prisma.admission_documents.findFirst({
              where: {
                application_id: applicationId,
                document_type_id: photoType.document_type_id,
              },
            })
          : await prisma.admission_documents.findFirst({
              where: {
                application_id: applicationId,
                mime_type: { startsWith: 'image/' },
              },
            });

        if (photoDoc && photoDoc.storage_path) {
          const rawExt =
            (photoDoc.original_file_name || photoDoc.storage_path)
              .split('.')
              .pop()
              ?.toLowerCase() || 'jpg';
          const ext = ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt)
            ? rawExt === 'jpeg'
              ? 'jpg'
              : rawExt
            : 'jpg';

          const destinationObjectKey = `${targetUserId}/avatar.${ext}`;
          const destinationAvatarPath = `profile-photos/${destinationObjectKey}`;

          // COPY from admission-documents to profile-photos without moving or deleting source
          await StorageService.copyFile({
            fromBucket: 'admission-documents',
            fromPath: photoDoc.storage_path,
            toBucket: 'profile-photos',
            toPath: destinationObjectKey,
          });

          // Save relative Storage path to users.avatar_url
          await UserAvatarRepository.updateAvatarPath(targetUserId, destinationAvatarPath);

          logger.info(
            `[StudentService] Successfully copied admission photo for application ${applicationId} to avatar path ${destinationAvatarPath} (user ${targetUserId})`,
          );
        }
      } catch (copyErr: any) {
        // Safe handling: Log storage failure without rolling back core student creation
        logger.warn(
          `[StudentService] Non-fatal warning: Failed copying admission photo to profile-photos for application ${applicationId}`,
          { error: copyErr?.message || String(copyErr) },
        );
      }
    }

    const fullStudent = await StudentRepository.findById(result.student.student_id);

    logger.info(
      `Student ${result.student.student_id} (${admissionNo}) enrolled successfully from application ${applicationId}`,
      {
        studentId: result.student.student_id,
        admissionNo,
        applicationId,
        performedBy,
        sectionId: body?.section_id,
      },
    );

    await StudentEvents.publish(StudentEventType.ENROLLED, {
      studentId: result.student.student_id,
      orgId: app.org_id,
      admissionNo,
      applicationId,
      performedBy: performedBy ? String(performedBy) : undefined,
      timestamp: new Date().toISOString(),
    });

    return {
      success: true,
      is_existing: false,
      student: fullStudent || result.student,
      enrollment: result.enrollment,
    };
  }
}
