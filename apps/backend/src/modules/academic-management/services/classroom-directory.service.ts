import prisma from '../../../lib/prismaClient';
import { AcademicError } from '../errors/academic.errors';

export type AssignmentCompletenessStatus = 'COMPLETE' | 'PARTIAL' | 'UNASSIGNED';

export interface ClassroomDirectoryCardDto {
  sectionId: string;
  academicYearGradeId: string;
  academicYearId: string;
  academicYearName: string;
  gradeId: string;
  gradeName: string;
  gradeCode: string;
  sectionName: string;
  roomNo: string | null;
  capacity: number | null;
  isActive: boolean;
  studentCount: number;
  configuredSubjectsCount: number;
  assignedSubjectTeachersCount: number;
  unassignedSubjectsCount: number;
  classTeacher: {
    staffId: string;
    employeeCode: string;
    fullName: string;
    avatarUrl: string | null;
    designation: string | null;
  } | null;
  completenessStatus: AssignmentCompletenessStatus;
}

export interface ClassroomDirectoryGradeGroupDto {
  academicYearGradeId: string;
  gradeId: string;
  gradeName: string;
  gradeCode: string;
  displayOrder: number;
  sections: ClassroomDirectoryCardDto[];
}

export interface ClassroomDirectorySummaryDto {
  totalClasses: number;
  totalSections: number;
  totalEnrolledStudents: number;
  totalSubjects: number;
  totalAssignedTeachers: number;
  sectionsWithoutClassTeachers: number;
  subjectsWithoutAssignedTeachers: number;
}

export interface ClassroomDirectoryResponseDto {
  academicYears: Array<{
    academicYearId: string;
    name: string;
    status: string;
    startDate: string;
    endDate: string;
  }>;
  selectedAcademicYear: {
    academicYearId: string;
    name: string;
    status: string;
  } | null;
  grades: Array<{
    academicYearGradeId: string;
    gradeId: string;
    gradeName: string;
    gradeCode: string;
  }>;
  summary: ClassroomDirectorySummaryDto;
  groups: ClassroomDirectoryGradeGroupDto[];
}

export class ClassroomDirectoryService {
  static async getDirectory(
    orgId: string,
    filters: {
      academicYearId?: string;
      gradeId?: string;
      sectionId?: string;
      search?: string;
    },
  ): Promise<ClassroomDirectoryResponseDto> {
    const academicYears = await prisma.academic_years.findMany({
      where: { org_id: orgId },
      orderBy: [{ start_date: 'desc' }],
      select: {
        academic_year_id: true,
        academic_year_name: true,
        status: true,
        start_date: true,
        end_date: true,
      },
    });

    if (academicYears.length === 0) {
      return {
        academicYears: [],
        selectedAcademicYear: null,
        grades: [],
        summary: {
          totalClasses: 0,
          totalSections: 0,
          totalEnrolledStudents: 0,
          totalSubjects: 0,
          totalAssignedTeachers: 0,
          sectionsWithoutClassTeachers: 0,
          subjectsWithoutAssignedTeachers: 0,
        },
        groups: [],
      };
    }

    const selectedYear =
      (filters.academicYearId
        ? academicYears.find((y) => y.academic_year_id === filters.academicYearId)
        : undefined) ||
      academicYears.find((y) =>
        ['teaching', 'open', 'admissions_open', 'examinations'].includes(y.status),
      ) ||
      academicYears[0];

    const yearGrades = await prisma.academic_year_grades.findMany({
      where: {
        academic_year_id: selectedYear.academic_year_id,
        academic_years: { org_id: orgId },
        is_active: true,
      },
      include: {
        grades: {
          select: {
            grade_id: true,
            grade_code: true,
            grade_name: true,
            display_order: true,
          },
        },
        sections: {
          where: { is_active: true },
          orderBy: { section_name: 'asc' },
          include: {
            staff: {
              select: {
                staff_id: true,
                employee_code: true,
                designations: { select: { designation_name: true } },
                users_staff_user_idTousers: {
                  select: { first_name: true, last_name: true, avatar_url: true },
                },
              },
            },
            section_subject_faculty_assignments: {
              where: { is_active: true },
              select: {
                faculty_assignment_id: true,
                academic_year_grade_subject_id: true,
                staff_id: true,
              },
            },
          },
        },
        academic_year_grade_subjects: {
          where: { is_active: true },
          select: {
            academic_year_grade_subject_id: true,
            subject_id: true,
          },
        },
      },
      orderBy: [{ grades: { display_order: 'asc' } }],
    });

    // Single aggregate query for active enrolled students per section (avoids N+1)
    const enrollmentCounts = await prisma.student_enrollments.groupBy({
      by: ['section_id'],
      where: {
        status: 'active',
        section_id: { not: null },
        academic_year_grades: {
          academic_year_id: selectedYear.academic_year_id,
          academic_years: { org_id: orgId },
        },
      },
      _count: { enrollment_id: true },
    });

    const studentCountBySection = new Map<string, number>();
    let totalEnrolledStudents = 0;
    for (const row of enrollmentCounts) {
      if (row.section_id) {
        studentCountBySection.set(row.section_id, row._count.enrollment_id);
        totalEnrolledStudents += row._count.enrollment_id;
      }
    }

    // Compute live year-wide summary statistics before UI search/grade/section filtering
    const distinctSubjects = new Set<string>();
    const distinctTeachers = new Set<string>();
    let totalSections = 0;
    let sectionsWithoutClassTeachers = 0;
    let subjectsWithoutAssignedTeachers = 0;

    const allGroups: ClassroomDirectoryGradeGroupDto[] = yearGrades.map((yg) => {
      const activeGradeSubjectIds = new Set<string>();
      for (const aygs of yg.academic_year_grade_subjects) {
        activeGradeSubjectIds.add(aygs.academic_year_grade_subject_id);
        distinctSubjects.add(aygs.subject_id);
      }

      const sectionCards: ClassroomDirectoryCardDto[] = yg.sections.map((sec) => {
        totalSections += 1;

        if (sec.class_teacher_id) {
          distinctTeachers.add(sec.class_teacher_id);
        } else {
          sectionsWithoutClassTeachers += 1;
        }

        const assignedSubjectIds = new Set<string>();
        const sectionTeachers = new Set<string>();
        for (const fa of sec.section_subject_faculty_assignments) {
          if (activeGradeSubjectIds.has(fa.academic_year_grade_subject_id)) {
            assignedSubjectIds.add(fa.academic_year_grade_subject_id);
            sectionTeachers.add(fa.staff_id);
            distinctTeachers.add(fa.staff_id);
          }
        }

        const configuredSubjectsCount = activeGradeSubjectIds.size;
        const assignedCount = assignedSubjectIds.size;
        const unassignedCount = Math.max(0, configuredSubjectsCount - assignedCount);
        subjectsWithoutAssignedTeachers += unassignedCount;

        let completenessStatus: AssignmentCompletenessStatus = 'COMPLETE';
        if (!sec.class_teacher_id && assignedCount === 0 && configuredSubjectsCount > 0) {
          completenessStatus = 'UNASSIGNED';
        } else if (!sec.class_teacher_id || unassignedCount > 0) {
          completenessStatus = 'PARTIAL';
        }

        const ctUser = sec.staff?.users_staff_user_idTousers;
        const ctName = ctUser ? `${ctUser.first_name || ''} ${ctUser.last_name || ''}`.trim() : '';

        return {
          sectionId: sec.section_id,
          academicYearGradeId: yg.academic_year_grade_id,
          academicYearId: selectedYear.academic_year_id,
          academicYearName: selectedYear.academic_year_name,
          gradeId: yg.grades.grade_id,
          gradeName: yg.grades.grade_name,
          gradeCode: yg.grades.grade_code,
          sectionName: sec.section_name,
          roomNo: sec.room_no,
          capacity: sec.capacity,
          isActive: sec.is_active,
          studentCount: studentCountBySection.get(sec.section_id) || 0,
          configuredSubjectsCount,
          assignedSubjectTeachersCount: sectionTeachers.size,
          unassignedSubjectsCount: unassignedCount,
          classTeacher: sec.staff
            ? {
                staffId: sec.staff.staff_id,
                employeeCode: sec.staff.employee_code,
                fullName: ctName || sec.staff.employee_code,
                avatarUrl: ctUser?.avatar_url || null,
                designation: sec.staff.designations?.designation_name || null,
              }
            : null,
          completenessStatus,
        };
      });

      return {
        academicYearGradeId: yg.academic_year_grade_id,
        gradeId: yg.grades.grade_id,
        gradeName: yg.grades.grade_name,
        gradeCode: yg.grades.grade_code,
        displayOrder: yg.grades.display_order,
        sections: sectionCards,
      };
    });

    // Apply filters (gradeId, sectionId, search) to groups
    const searchLower = filters.search?.trim().toLowerCase() || '';
    const filteredGroups = allGroups
      .filter((g) => !filters.gradeId || g.gradeId === filters.gradeId)
      .map((g) => ({
        ...g,
        sections: g.sections.filter((sec) => {
          if (filters.sectionId && sec.sectionId !== filters.sectionId) return false;
          if (!searchLower) return true;
          const haystack = [
            sec.gradeName,
            sec.gradeCode,
            sec.sectionName,
            `${sec.gradeName} ${sec.sectionName}`,
            sec.classTeacher?.fullName || '',
            sec.roomNo || '',
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(searchLower);
        }),
      }))
      .filter((g) => g.sections.length > 0);

    return {
      academicYears: academicYears.map((y) => ({
        academicYearId: y.academic_year_id,
        name: y.academic_year_name,
        status: y.status,
        startDate: y.start_date.toISOString(),
        endDate: y.end_date.toISOString(),
      })),
      selectedAcademicYear: {
        academicYearId: selectedYear.academic_year_id,
        name: selectedYear.academic_year_name,
        status: selectedYear.status,
      },
      grades: allGroups.map((g) => ({
        academicYearGradeId: g.academicYearGradeId,
        gradeId: g.gradeId,
        gradeName: g.gradeName,
        gradeCode: g.gradeCode,
      })),
      summary: {
        totalClasses: yearGrades.length,
        totalSections,
        totalEnrolledStudents,
        totalSubjects: distinctSubjects.size,
        totalAssignedTeachers: distinctTeachers.size,
        sectionsWithoutClassTeachers,
        subjectsWithoutAssignedTeachers,
      },
      groups: filteredGroups,
    };
  }

  static async getSectionDetail(
    orgId: string,
    sectionId: string,
    options: { canViewContact: boolean },
  ) {
    const section = await prisma.sections.findFirst({
      where: {
        section_id: sectionId,
        academic_year_grades: {
          academic_years: { org_id: orgId },
        },
      },
      include: {
        academic_year_grades: {
          include: {
            academic_years: {
              select: {
                academic_year_id: true,
                academic_year_name: true,
                status: true,
              },
            },
            grades: {
              select: {
                grade_id: true,
                grade_name: true,
                grade_code: true,
              },
            },
            academic_year_grade_subjects: {
              where: { is_active: true },
              orderBy: { display_order: 'asc' },
              include: {
                subjects: {
                  select: {
                    subject_id: true,
                    subject_name: true,
                    subject_code: true,
                  },
                },
              },
            },
          },
        },
        staff: {
          select: {
            staff_id: true,
            employee_code: true,
            is_active: true,
            designations: { select: { designation_name: true } },
            departments: { select: { department_name: true } },
            users_staff_user_idTousers: {
              select: {
                user_id: true,
                first_name: true,
                last_name: true,
                email: true,
                phone: true,
                avatar_url: true,
              },
            },
          },
        },
        section_subject_faculty_assignments: {
          where: { is_active: true },
          include: {
            staff: {
              select: {
                staff_id: true,
                employee_code: true,
                is_active: true,
                designations: { select: { designation_name: true } },
                users_staff_user_idTousers: {
                  select: {
                    user_id: true,
                    first_name: true,
                    last_name: true,
                    avatar_url: true,
                  },
                },
              },
            },
          },
          orderBy: { created_at: 'asc' },
        },
      },
    });

    if (!section) {
      throw new AcademicError('Section not found in organization', 404, 'SECTION_NOT_FOUND');
    }

    const studentCount = await prisma.student_enrollments.count({
      where: {
        section_id: section.section_id,
        status: 'active',
        academic_year_grades: {
          academic_years: { org_id: orgId },
        },
      },
    });

    const ayg = section.academic_year_grades;
    const ctStaff = section.staff;
    const ctUser = ctStaff?.users_staff_user_idTousers;

    const classTeacher = ctStaff
      ? {
          staffId: ctStaff.staff_id,
          employeeCode: ctStaff.employee_code,
          fullName:
            `${ctUser?.first_name || ''} ${ctUser?.last_name || ''}`.trim() ||
            ctStaff.employee_code,
          avatarUrl: ctUser?.avatar_url || null,
          designation: ctStaff.designations?.designation_name || null,
          department: ctStaff.departments?.department_name || null,
          email: options.canViewContact ? ctUser?.email || null : null,
          phone: options.canViewContact ? ctUser?.phone || null : null,
          isActive: ctStaff.is_active,
        }
      : null;

    const assignmentsByAygs = new Map<string, typeof section.section_subject_faculty_assignments>();
    for (const fa of section.section_subject_faculty_assignments) {
      const list = assignmentsByAygs.get(fa.academic_year_grade_subject_id) || [];
      list.push(fa);
      assignmentsByAygs.set(fa.academic_year_grade_subject_id, list);
    }

    const subjects = ayg.academic_year_grade_subjects.map((aygs) => {
      const activeAssignments = assignmentsByAygs.get(aygs.academic_year_grade_subject_id) || [];
      return {
        academicYearGradeSubjectId: aygs.academic_year_grade_subject_id,
        subjectId: aygs.subjects.subject_id,
        subjectName: aygs.subjects.subject_name,
        subjectCode: aygs.subjects.subject_code,
        subjectRequirement: aygs.subject_requirement,
        weeklyPeriods: aygs.weekly_periods,
        isAssigned: activeAssignments.length > 0,
        teachers: activeAssignments.map((fa) => {
          const u = fa.staff.users_staff_user_idTousers;
          return {
            facultyAssignmentId: fa.faculty_assignment_id,
            staffId: fa.staff.staff_id,
            employeeCode: fa.staff.employee_code,
            fullName:
              `${u?.first_name || ''} ${u?.last_name || ''}`.trim() || fa.staff.employee_code,
            avatarUrl: u?.avatar_url || null,
            designation: fa.staff.designations?.designation_name || null,
            assignmentRole: fa.assignment_role,
            isActive: fa.is_active,
            effectiveFrom: fa.effective_from.toISOString(),
          };
        }),
      };
    });

    const assignedSubjectsCount = subjects.filter((s) => s.isAssigned).length;
    const unassignedSubjectsCount = subjects.length - assignedSubjectsCount;

    const alerts: Array<{ severity: 'warning' | 'info'; message: string }> = [];
    if (!classTeacher) {
      alerts.push({
        severity: 'warning',
        message: 'No Class Teacher is currently designated for this section.',
      });
    }
    if (unassignedSubjectsCount > 0) {
      alerts.push({
        severity: 'warning',
        message: `${unassignedSubjectsCount} configured subject(s) do not have an assigned teacher.`,
      });
    }
    if (studentCount === 0) {
      alerts.push({
        severity: 'info',
        message: 'No active students are currently enrolled in this section.',
      });
    }

    // Consolidated Teaching Assignment Summary
    const teachingSummary: Array<{
      id: string;
      subjectName: string;
      subjectCode: string | null;
      teacherName: string;
      employeeCode: string | null;
      assignmentType: 'Subject Teacher' | 'Class Teacher';
      assignmentRole: string | null;
      status: string;
    }> = [];

    for (const subj of subjects) {
      for (const t of subj.teachers) {
        teachingSummary.push({
          id: t.facultyAssignmentId,
          subjectName: subj.subjectName,
          subjectCode: subj.subjectCode,
          teacherName: t.fullName,
          employeeCode: t.employeeCode,
          assignmentType: 'Subject Teacher',
          assignmentRole: t.assignmentRole,
          status: t.isActive ? 'Active' : 'Inactive',
        });
      }
    }

    if (classTeacher) {
      teachingSummary.push({
        id: `class-teacher-${section.section_id}`,
        subjectName: 'Class Responsibility',
        subjectCode: null,
        teacherName: classTeacher.fullName,
        employeeCode: classTeacher.employeeCode,
        assignmentType: 'Class Teacher',
        assignmentRole: 'Class Teacher',
        status: classTeacher.isActive ? 'Active' : 'Inactive',
      });
    }

    const totalRequirements = subjects.length + 1;
    const completedRequirements = assignedSubjectsCount + (classTeacher ? 1 : 0);
    const completionPercent =
      totalRequirements > 0 ? Math.round((completedRequirements / totalRequirements) * 100) : 100;

    return {
      sectionId: section.section_id,
      academicYearGradeId: ayg.academic_year_grade_id,
      academicYearId: ayg.academic_years.academic_year_id,
      academicYearName: ayg.academic_years.academic_year_name,
      academicYearStatus: ayg.academic_years.status,
      gradeId: ayg.grades.grade_id,
      gradeName: ayg.grades.grade_name,
      gradeCode: ayg.grades.grade_code,
      sectionName: section.section_name,
      roomNo: section.room_no,
      capacity: section.capacity,
      isActive: section.is_active,
      studentCount,
      subjectCount: subjects.length,
      assignedSubjectsCount,
      unassignedSubjectsCount,
      completionPercent,
      classTeacher,
      subjects,
      teachingSummary,
      alerts,
    };
  }

  static async getSectionStudents(
    orgId: string,
    sectionId: string,
    params: { search?: string; page: number; limit: number },
  ) {
    const section = await prisma.sections.findFirst({
      where: {
        section_id: sectionId,
        academic_year_grades: { academic_years: { org_id: orgId } },
      },
      select: { section_id: true, academic_year_grade_id: true },
    });

    if (!section) {
      throw new AcademicError('Section not found in organization', 404, 'SECTION_NOT_FOUND');
    }

    const search = params.search?.trim();
    const where: any = {
      section_id: sectionId,
      status: 'active',
      academic_year_grades: { academic_years: { org_id: orgId } },
    };

    if (search) {
      where.OR = [
        { roll_number: { contains: search, mode: 'insensitive' } },
        {
          students: {
            OR: [
              { first_name: { contains: search, mode: 'insensitive' } },
              { last_name: { contains: search, mode: 'insensitive' } },
              { admission_no: { contains: search, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    const [total, enrollments] = await Promise.all([
      prisma.student_enrollments.count({ where }),
      prisma.student_enrollments.findMany({
        where,
        skip: (params.page - 1) * params.limit,
        take: params.limit,
        orderBy: [{ roll_number: 'asc' }, { students: { first_name: 'asc' } }],
        select: {
          enrollment_id: true,
          roll_number: true,
          enrollment_date: true,
          status: true,
          students: {
            select: {
              student_id: true,
              admission_no: true,
              first_name: true,
              last_name: true,
              status: true,
              users_students_user_idTousers: {
                select: { avatar_url: true },
              },
            },
          },
        },
      }),
    ]);

    return {
      items: enrollments.map((enr) => ({
        enrollmentId: enr.enrollment_id,
        studentId: enr.students.student_id,
        fullName: `${enr.students.first_name || ''} ${enr.students.last_name || ''}`.trim(),
        rollNumber: enr.roll_number || null,
        admissionNo: enr.students.admission_no,
        avatarUrl: enr.students.users_students_user_idTousers?.avatar_url || null,
        enrollmentStatus: enr.status,
        studentStatus: enr.students.status,
      })),
      meta: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.limit)),
      },
    };
  }
}
