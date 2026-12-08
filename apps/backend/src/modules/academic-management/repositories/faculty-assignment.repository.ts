import prisma from '../../../lib/prismaClient';
import { ListFacultyAssignmentsDto } from '../dto/request/faculty-assignment.dto';

export class FacultyAssignmentRepository {
  /**
   * Resolve target academic year for an org (explicit ID or current teaching/latest year).
   */
  static async resolveAcademicYear(orgId: string, academicYearId?: string) {
    if (academicYearId) {
      return prisma.academic_years.findFirst({
        where: { academic_year_id: academicYearId, org_id: orgId },
        select: {
          academic_year_id: true,
          academic_year_name: true,
          status: true,
          start_date: true,
          end_date: true,
        },
      });
    }

    const teachingYear = await prisma.academic_years.findFirst({
      where: { org_id: orgId, status: 'teaching' },
      orderBy: { start_date: 'desc' },
      select: {
        academic_year_id: true,
        academic_year_name: true,
        status: true,
        start_date: true,
        end_date: true,
      },
    });
    if (teachingYear) return teachingYear;

    return prisma.academic_years.findFirst({
      where: { org_id: orgId },
      orderBy: { start_date: 'desc' },
      select: {
        academic_year_id: true,
        academic_year_name: true,
        status: true,
        start_date: true,
        end_date: true,
      },
    });
  }

  /**
   * List active eligible staff/teachers in the organization with designation & subject qualifications.
   */
  static async getEligibleTeachers(orgId: string, search?: string) {
    const where: any = {
      org_id: orgId,
      is_active: true,
      users_staff_user_idTousers: {
        status: 'active',
      },
    };

    if (search && search.trim().length > 0) {
      const q = search.trim();
      where.OR = [
        { employee_code: { contains: q, mode: 'insensitive' } },
        { users_staff_user_idTousers: { first_name: { contains: q, mode: 'insensitive' } } },
        { users_staff_user_idTousers: { last_name: { contains: q, mode: 'insensitive' } } },
        { users_staff_user_idTousers: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const staffList = await prisma.staff.findMany({
      where,
      include: {
        users_staff_user_idTousers: {
          select: {
            user_id: true,
            first_name: true,
            last_name: true,
            email: true,
            status: true,
          },
        },
        designations: {
          select: {
            designation_id: true,
            designation_name: true,
            is_teaching_role: true,
          },
        },
        departments: {
          select: {
            department_id: true,
            department_name: true,
          },
        },
        staff_subject_qualifications: {
          where: { is_active: true },
          select: {
            subject_id: true,
            is_verified: true,
          },
        },
      },
      orderBy: [
        { designations: { is_teaching_role: 'desc' } },
        { users_staff_user_idTousers: { first_name: 'asc' } },
      ],
    });

    return staffList.map((st) => {
      const u = st.users_staff_user_idTousers;
      return {
        staff_id: st.staff_id,
        user_id: st.user_id,
        employee_code: st.employee_code,
        full_name: `${u?.first_name || ''} ${u?.last_name || ''}`.trim() || st.employee_code,
        email: u?.email || null,
        is_active: st.is_active,
        user_status: u?.status || 'active',
        designation_name: st.designations?.designation_name || null,
        is_teaching_role: st.designations?.is_teaching_role ?? false,
        department_name: st.departments?.department_name || null,
        qualified_subject_ids: st.staff_subject_qualifications.map((q) => q.subject_id),
        verified_subject_ids: st.staff_subject_qualifications
          .filter((q) => q.is_verified)
          .map((q) => q.subject_id),
      };
    });
  }

  /**
   * Fetch full Grade -> Section -> Class Teacher & Mapped Subjects -> Subject Teachers matrix
   * for an academic year, strictly scoped to orgId.
   */
  static async getAssignmentMatrixData(
    orgId: string,
    academicYearId: string,
    filters: ListFacultyAssignmentsDto,
  ) {
    const yearGradeWhere: any = {
      academic_year_id: academicYearId,
      academic_years: { org_id: orgId },
      is_active: true,
    };
    if (filters.academic_year_grade_id) {
      yearGradeWhere.academic_year_grade_id = filters.academic_year_grade_id;
    }
    if (filters.grade_id) {
      yearGradeWhere.grade_id = filters.grade_id;
    }

    const yearGrades = await prisma.academic_year_grades.findMany({
      where: yearGradeWhere,
      include: {
        grades: {
          select: {
            grade_id: true,
            grade_name: true,
            grade_code: true,
            display_order: true,
          },
        },
        sections: {
          where: {
            is_active: true,
            ...(filters.section_id ? { section_id: filters.section_id } : {}),
          },
          orderBy: { section_name: 'asc' },
          include: {
            staff: {
              include: {
                users_staff_user_idTousers: {
                  select: {
                    first_name: true,
                    last_name: true,
                    email: true,
                    status: true,
                  },
                },
                designations: {
                  select: { designation_name: true, is_teaching_role: true },
                },
              },
            },
            section_subject_faculty_assignments: {
              where: { is_active: true },
              orderBy: [{ assignment_role: 'asc' }, { created_at: 'desc' }],
              include: {
                staff: {
                  include: {
                    users_staff_user_idTousers: {
                      select: {
                        first_name: true,
                        last_name: true,
                        email: true,
                        status: true,
                      },
                    },
                    designations: {
                      select: { designation_name: true, is_teaching_role: true },
                    },
                  },
                },
              },
            },
          },
        },
        academic_year_grade_subjects: {
          where: {
            is_active: true,
            ...(filters.subject_id ? { subject_id: filters.subject_id } : {}),
          },
          orderBy: [{ display_order: 'asc' }, { subjects: { subject_name: 'asc' } }],
          include: {
            subjects: {
              select: {
                subject_id: true,
                subject_name: true,
                subject_code: true,
                is_active: true,
              },
            },
          },
        },
      },
      orderBy: {
        grades: { display_order: 'asc' },
      },
    });

    return yearGrades;
  }

  static async findSectionScoped(orgId: string, sectionId: string) {
    return prisma.sections.findFirst({
      where: {
        section_id: sectionId,
        academic_year_grades: {
          academic_years: { org_id: orgId },
        },
      },
      include: {
        academic_year_grades: {
          include: {
            academic_years: true,
            grades: true,
          },
        },
      },
    });
  }

  static async findYearGradeSubjectScoped(orgId: string, aygsId: string) {
    return prisma.academic_year_grade_subjects.findFirst({
      where: {
        academic_year_grade_subject_id: aygsId,
        academic_year_grades: {
          academic_years: { org_id: orgId },
        },
      },
      include: {
        subjects: true,
        academic_year_grades: true,
      },
    });
  }

  static async findActiveStaffScoped(orgId: string, staffId: string) {
    return prisma.staff.findFirst({
      where: {
        staff_id: staffId,
        org_id: orgId,
      },
      include: {
        users_staff_user_idTousers: {
          select: {
            user_id: true,
            first_name: true,
            last_name: true,
            email: true,
            status: true,
          },
        },
        designations: {
          select: {
            designation_name: true,
            is_teaching_role: true,
          },
        },
      },
    });
  }

  static async findAssignmentByIdScoped(orgId: string, assignmentId: string) {
    return prisma.section_subject_faculty_assignments.findFirst({
      where: {
        faculty_assignment_id: assignmentId,
        sections: {
          academic_year_grades: {
            academic_years: { org_id: orgId },
          },
        },
      },
      include: {
        sections: {
          include: {
            academic_year_grades: {
              include: { grades: true, academic_years: true },
            },
          },
        },
        academic_year_grade_subjects: {
          include: { subjects: true },
        },
        staff: {
          include: {
            users_staff_user_idTousers: true,
          },
        },
      },
    });
  }
}
