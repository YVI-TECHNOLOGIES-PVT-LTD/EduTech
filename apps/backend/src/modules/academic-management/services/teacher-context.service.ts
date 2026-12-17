import { TeacherContextRepository } from '../repositories/teacher-context.repository';
import { LessonPlanningRepository } from '../repositories/lesson-planning.repository';
import { AcademicError } from '../errors/academic.errors';
import { normalizeRoles } from '../../../rbac/role-normalization';

export class TeacherContextService {
  /**
   * Resolves the staff record for the requesting user, with administrative override support.
   * If caller has ADMIN or SUPERADMIN role and passes requestedStaffId, uses requestedStaffId.
   * Otherwise strictly resolves caller's own user_id.
   */
  static async resolveTeacherStaff(
    orgId: string,
    userId: string,
    requestedStaffId?: string,
    roles: string[] = [],
  ) {
    const normalizedRoles = normalizeRoles(roles);
    const isAdministrative = normalizedRoles.some((r) =>
      ['ADMIN', 'ORG_ADMIN', 'SUPERADMIN', 'SUPER_ADMIN', 'HOI', 'PRINCIPAL'].includes(r),
    );

    let staff = null;
    if (isAdministrative && requestedStaffId) {
      staff = await TeacherContextRepository.findStaffById(orgId, requestedStaffId);
      if (!staff) {
        throw new AcademicError(
          `Staff record with ID '${requestedStaffId}' not found in this institution.`,
          404,
          'STAFF_NOT_FOUND',
        );
      }
    } else {
      staff = await TeacherContextRepository.findStaffByUserId(orgId, userId);
      if (!staff && isAdministrative) {
        staff = await TeacherContextRepository.findFirstStaff(orgId);
      }
      if (!staff) {
        throw new AcademicError(
          `No active staff record found associated with your user account in this institution.`,
          404,
          'STAFF_NOT_FOUND',
        );
      }
    }

    return staff;
  }

  /**
   * Teacher Dashboard Aggregation
   */
  static async getTeacherDashboard(orgId: string, staffId: string, academicYearId?: string) {
    // Current day of the week (1 = Monday, 7 = Sunday)
    const now = new Date();
    const jsDay = now.getDay();
    const weekday = jsDay === 0 ? 7 : jsDay;

    const [sections, subjects, todaySchedule, workload, lessonPlans] = await Promise.all([
      TeacherContextRepository.getAssignedSections(orgId, staffId, academicYearId),
      TeacherContextRepository.getAssignedSubjects(orgId, staffId, academicYearId),
      TeacherContextRepository.getTeacherSchedule(orgId, staffId, weekday, academicYearId),
      TeacherContextRepository.getTeacherWorkload(orgId, staffId, academicYearId),
      TeacherContextRepository.getTeacherLessonPlans(orgId, staffId, academicYearId),
    ]);

    return {
      teacher_staff_id: staffId,
      current_weekday: weekday,
      assigned_sections_count: sections.length,
      assigned_subjects_count: subjects.length,
      total_weekly_periods: workload.total_weekly_periods,
      today_periods_count: todaySchedule.length,
      authored_lesson_plans_count: lessonPlans.length,
      today_schedule: todaySchedule.map((entry) => ({
        entry_id: entry.timetable_entry_id,
        weekday: entry.weekday,
        period_name: entry.bell_schedule_periods?.period_name || '',
        start_time: entry.bell_schedule_periods?.start_time
          ? String(entry.bell_schedule_periods.start_time)
          : '',
        end_time: entry.bell_schedule_periods?.end_time
          ? String(entry.bell_schedule_periods.end_time)
          : '',
        section_name: entry.sections?.section_name || '',
        grade_name: entry.sections?.academic_year_grades?.grades?.grade_name || '',
        subject_name: entry.academic_year_grade_subjects?.subjects?.subject_name || '',
        subject_code: entry.academic_year_grade_subjects?.subjects?.subject_code || '',
        classroom: entry.classrooms?.room_name || entry.classrooms?.room_code || null,
        lesson_type: entry.lesson_type,
        topic: entry.lesson_topic,
      })),
      sections_summary: sections.slice(0, 5),
      workload_summary: workload,
    };
  }

  /**
   * Get Assigned Sections
   */
  static async getTeacherClasses(orgId: string, staffId: string, academicYearId?: string) {
    return TeacherContextRepository.getAssignedSections(orgId, staffId, academicYearId);
  }

  /**
   * Get Assigned Subjects
   */
  static async getTeacherSubjects(orgId: string, staffId: string, academicYearId?: string) {
    return TeacherContextRepository.getAssignedSubjects(orgId, staffId, academicYearId);
  }

  /**
   * Get Teacher Timetable / Schedule
   */
  static async getTeacherSchedule(
    orgId: string,
    staffId: string,
    weekday?: number,
    academicYearId?: string,
  ) {
    return TeacherContextRepository.getTeacherSchedule(orgId, staffId, weekday, academicYearId);
  }

  /**
   * Get Teacher Curriculum Plans
   */
  static async getTeacherCurriculum(orgId: string, staffId: string, academicYearId?: string) {
    return TeacherContextRepository.getAssignedCurriculum(orgId, staffId, academicYearId);
  }

  /**
   * Get Teacher Lesson Plans
   */
  static async getTeacherLessonPlans(orgId: string, staffId: string, academicYearId?: string) {
    return TeacherContextRepository.getTeacherLessonPlans(orgId, staffId, academicYearId);
  }

  /**
   * Get Teacher Workload
   */
  static async getTeacherWorkload(orgId: string, staffId: string, academicYearId?: string) {
    return TeacherContextRepository.getTeacherWorkload(orgId, staffId, academicYearId);
  }

  /**
   * Teacher Unit & Syllabus Progress View (Read-Only against Stage-1 Persistence).
   * Enforces strict active & effective section_subject_faculty_assignments ownership.
   */
  static async getTeacherUnitProgress(
    orgId: string,
    staffId: string,
    filters: {
      academicYearId?: string;
      sectionId?: string;
      academicYearGradeSubjectId?: string;
    } = {},
  ) {
    const {
      assignments,
      plans,
      progressRows = [],
    } = await TeacherContextRepository.getTeacherUnitProgressData(
      orgId,
      staffId,
      filters.academicYearId,
    );

    if (filters.sectionId) {
      const hasSection = assignments.some((a) => a.section_id === filters.sectionId);
      if (!hasSection) {
        throw new AcademicError(
          'Forbidden: You do not have an active assignment for the selected section.',
          403,
          'FORBIDDEN_TEACHER_ASSIGNMENT',
        );
      }
    }

    if (filters.academicYearGradeSubjectId) {
      const hasSubject = assignments.some(
        (a) => a.academic_year_grade_subject_id === filters.academicYearGradeSubjectId,
      );
      if (!hasSubject) {
        throw new AcademicError(
          'Forbidden: You do not have an active assignment for the selected subject.',
          403,
          'FORBIDDEN_TEACHER_ASSIGNMENT',
        );
      }
    }

    if (filters.sectionId && filters.academicYearGradeSubjectId) {
      const hasPair = assignments.some(
        (a) =>
          a.section_id === filters.sectionId &&
          a.academic_year_grade_subject_id === filters.academicYearGradeSubjectId,
      );
      if (!hasPair) {
        throw new AcademicError(
          'Forbidden: Selected subject is not assigned to you for this section.',
          403,
          'FORBIDDEN_TEACHER_ASSIGNMENT',
        );
      }
    }

    const filteredAssignments = assignments.filter((a) => {
      if (filters.sectionId && a.section_id !== filters.sectionId) return false;
      if (
        filters.academicYearGradeSubjectId &&
        a.academic_year_grade_subject_id !== filters.academicYearGradeSubjectId
      ) {
        return false;
      }
      return true;
    });

    // Latest published curriculum plan per academic_year_grade_subject_id
    const planByAygs = new Map<string, (typeof plans)[number]>();
    for (const p of plans) {
      if (!planByAygs.has(p.academic_year_grade_subject_id)) {
        planByAygs.set(p.academic_year_grade_subject_id, p);
      }
    }

    const progressByKey = new Map<string, (typeof progressRows)[number]>();
    for (const row of progressRows) {
      progressByKey.set(`${row.section_id}:${row.curriculum_unit_id}`, row);
    }

    const units: Array<{
      curriculum_unit_id: string;
      curriculum_plan_id: string;
      plan_title: string;
      faculty_assignment_id: string;
      academic_year_id: string;
      academic_year_name: string;
      grade_id: string;
      grade_name: string;
      section_id: string;
      section_name: string;
      academic_year_grade_subject_id: string;
      subject_id: string;
      subject_name: string;
      subject_code: string;
      sequence_number: number;
      unit_code: string | null;
      unit_title: string;
      unit_description: string | null;
      planned_start_date: string | null;
      planned_end_date: string | null;
      planned_duration_periods: number | null;
      outcomes_count: number;
      authored_lesson_plans_count: number;
      lesson_plans: Array<{
        lesson_plan_id: string;
        lesson_title: string;
        planned_date: string | null;
      }>;
      started_at: string | null;
      completed_at: string | null;
      updated_at: string;
      persisted_status: string;
      persisted_remarks: string | null;
    }> = [];

    for (const a of filteredAssignments) {
      const plan = planByAygs.get(a.academic_year_grade_subject_id);
      if (!plan) continue;
      const ayg = a.sections?.academic_year_grades;
      for (const u of plan.curriculum_plan_units || []) {
        const progress = progressByKey.get(`${a.section_id}:${u.curriculum_unit_id}`);
        units.push({
          curriculum_unit_id: u.curriculum_unit_id,
          curriculum_plan_id: plan.curriculum_plan_id,
          plan_title: plan.plan_title,
          faculty_assignment_id: a.faculty_assignment_id,
          academic_year_id: ayg?.academic_years?.academic_year_id || '',
          academic_year_name: ayg?.academic_years?.academic_year_name || '',
          grade_id: ayg?.grades?.grade_id || '',
          grade_name: ayg?.grades?.grade_name || '',
          section_id: a.section_id,
          section_name: a.sections?.section_name || '',
          academic_year_grade_subject_id: a.academic_year_grade_subject_id,
          subject_id: a.academic_year_grade_subjects?.subjects?.subject_id || '',
          subject_name: a.academic_year_grade_subjects?.subjects?.subject_name || '',
          subject_code: a.academic_year_grade_subjects?.subjects?.subject_code || '',
          sequence_number: u.sequence_number,
          unit_code: u.unit_code || null,
          unit_title: u.unit_title,
          unit_description: u.unit_description || null,
          planned_start_date: u.planned_start_date
            ? new Date(u.planned_start_date).toISOString().slice(0, 10)
            : null,
          planned_end_date: u.planned_end_date
            ? new Date(u.planned_end_date).toISOString().slice(0, 10)
            : null,
          planned_duration_periods: u.planned_duration_periods ?? null,
          outcomes_count: u._count?.curriculum_learning_outcomes ?? 0,
          authored_lesson_plans_count: (u.lesson_plans || []).length,
          lesson_plans: (u.lesson_plans || []).map((lp) => ({
            lesson_plan_id: lp.lesson_plan_id,
            lesson_title: lp.lesson_title,
            planned_date: lp.planned_date
              ? new Date(lp.planned_date).toISOString().slice(0, 10)
              : null,
          })),
          started_at: progress?.started_at ? new Date(progress.started_at).toISOString() : null,
          completed_at: progress?.completed_at
            ? new Date(progress.completed_at).toISOString()
            : null,
          updated_at: progress?.updated_at
            ? new Date(progress.updated_at).toISOString()
            : u.updated_at
              ? new Date(u.updated_at).toISOString()
              : '',
          persisted_status: progress?.status ?? 'NOT_STARTED',
          persisted_remarks: progress?.teacher_remarks ?? null,
        });
      }
    }

    const distinctSections = new Set(assignments.map((a) => a.section_id));
    const distinctSubjects = new Set(
      assignments.map((a) => a.academic_year_grade_subjects?.subjects?.subject_id).filter(Boolean),
    );

    const completedUnits = units.filter((u) => u.persisted_status === 'COMPLETED').length;
    const ongoingUnits = units.filter(
      (u) => u.persisted_status === 'ONGOING' || u.persisted_status === 'PARTIALLY_COMPLETED',
    ).length;
    const notStartedUnits = units.filter((u) => u.persisted_status === 'NOT_STARTED').length;
    const applicableUnits = units.filter((u) => u.persisted_status !== 'NOT_APPLICABLE');
    const coveragePercent =
      units.length === 0
        ? null
        : applicableUnits.length === 0
          ? 100
          : Number(((completedUnits / applicableUnits.length) * 100).toFixed(1));

    return {
      teacher_staff_id: staffId,
      assignments: assignments.map((a) => ({
        faculty_assignment_id: a.faculty_assignment_id,
        academic_year_id: a.sections?.academic_year_grades?.academic_years?.academic_year_id || '',
        academic_year_name:
          a.sections?.academic_year_grades?.academic_years?.academic_year_name || '',
        grade_id: a.sections?.academic_year_grades?.grades?.grade_id || '',
        grade_name: a.sections?.academic_year_grades?.grades?.grade_name || '',
        section_id: a.section_id,
        section_name: a.sections?.section_name || '',
        academic_year_grade_subject_id: a.academic_year_grade_subject_id,
        subject_id: a.academic_year_grade_subjects?.subjects?.subject_id || '',
        subject_name: a.academic_year_grade_subjects?.subjects?.subject_name || '',
        subject_code: a.academic_year_grade_subjects?.subjects?.subject_code || '',
        assignment_role: a.assignment_role,
      })),
      units,
      summary: {
        assigned_subjects_count: distinctSubjects.size,
        assigned_sections_count: distinctSections.size,
        total_units: units.length,
        completed_units: completedUnits,
        ongoing_units: ongoingUnits,
        not_started_units: notStartedUnits,
        coverage_percent: coveragePercent,
      },
      persistence_capability: {
        persistence_supported: true,
        section_scoped_progress_supported: true,
        audit_history_supported: true,
        supported_statuses: [
          'NOT_STARTED',
          'ONGOING',
          'PARTIALLY_COMPLETED',
          'COMPLETED',
          'ON_HOLD',
          'NOT_APPLICABLE',
        ],
        unsupported_statuses: [] as string[],
        limitation_reason: null as string | null,
      },
    };
  }

  /**
   * Updates section-scoped unit progress for an authorized teacher and records an audit history entry.
   */
  static async updateTeacherUnitProgress(
    orgId: string,
    userId: string,
    staffId: string,
    input: {
      curriculum_unit_id: string;
      section_id: string;
      academic_year_grade_subject_id: string;
      status: string;
      remarks?: string | null;
    },
  ) {
    const allowedStatuses = [
      'NOT_STARTED',
      'ONGOING',
      'PARTIALLY_COMPLETED',
      'COMPLETED',
      'ON_HOLD',
      'NOT_APPLICABLE',
    ] as const;

    if (!allowedStatuses.includes(input.status as any)) {
      throw new AcademicError(
        `Invalid unit progress status '${input.status}'.`,
        400,
        'VALIDATION_ERROR',
      );
    }

    if (!input.curriculum_unit_id || !input.section_id || !input.academic_year_grade_subject_id) {
      throw new AcademicError(
        'curriculum_unit_id, section_id, and academic_year_grade_subject_id are required.',
        400,
        'VALIDATION_ERROR',
      );
    }

    const authResult = await TeacherContextRepository.findAuthorizedUnitAssignment(
      orgId,
      staffId,
      input.section_id,
      input.academic_year_grade_subject_id,
      input.curriculum_unit_id,
    );

    if (!authResult) {
      throw new AcademicError(
        'Forbidden: You do not have an active assignment for this section and subject.',
        403,
        'FORBIDDEN_TEACHER_ASSIGNMENT',
      );
    }

    if (!authResult.unit) {
      throw new AcademicError(
        `Curriculum unit '${input.curriculum_unit_id}' was not found in a published plan for this subject.`,
        404,
        'NOT_FOUND',
      );
    }

    const remarks =
      typeof input.remarks === 'string' && input.remarks.trim().length > 0
        ? input.remarks.trim()
        : null;

    return TeacherContextRepository.upsertTeacherUnitProgress({
      curriculumUnitId: input.curriculum_unit_id,
      sectionId: input.section_id,
      status: input.status as (typeof allowedStatuses)[number],
      remarks,
      userId,
      facultyAssignmentId: authResult.assignment.faculty_assignment_id,
    });
  }

  /**
   * Returns section-scoped unit progress audit history for an authorized teacher.
   */
  static async getTeacherUnitProgressHistory(
    orgId: string,
    staffId: string,
    curriculumUnitId: string,
    sectionId: string,
    academicYearGradeSubjectId: string,
  ) {
    const authResult = await TeacherContextRepository.findAuthorizedUnitAssignment(
      orgId,
      staffId,
      sectionId,
      academicYearGradeSubjectId,
      curriculumUnitId,
    );

    if (!authResult) {
      throw new AcademicError(
        'Forbidden: You do not have an active assignment for this section and subject.',
        403,
        'FORBIDDEN_TEACHER_ASSIGNMENT',
      );
    }

    return TeacherContextRepository.getTeacherUnitProgressHistory(curriculumUnitId, sectionId);
  }

  /**
   * Enforces strict lesson plan ownership boundary.
   * If caller is ADMIN or SUPERADMIN, access is permitted institution-wide.
   * If caller is TEACHER, access is restricted strictly to plans authored by that teacher.
   */
  static async verifyLessonPlanOwnership(
    orgId: string,
    userId: string,
    lessonPlanId: string,
    roles: string[] = [],
  ) {
    const isAdministrative = roles.some((r) =>
      ['ADMIN', 'ORG_ADMIN', 'SUPERADMIN', 'SUPER_ADMIN', 'HOI', 'PRINCIPAL'].includes(r),
    );

    const plan = await LessonPlanningRepository.findSavedPlanById(orgId, lessonPlanId);
    if (!plan) {
      throw new AcademicError(
        `Saved lesson plan '${lessonPlanId}' was not found.`,
        404,
        'NOT_FOUND',
      );
    }

    if (isAdministrative) {
      return plan;
    }

    // Must be caller's own plan
    const staff = await TeacherContextRepository.findStaffByUserId(orgId, userId);
    if (!staff || plan.teacher_staff_id !== staff.staff_id) {
      throw new AcademicError(
        'Forbidden: Teachers may only access their own lesson plans.',
        403,
        'FORBIDDEN_LESSON_PLAN_ACCESS',
      );
    }

    return plan;
  }
}
