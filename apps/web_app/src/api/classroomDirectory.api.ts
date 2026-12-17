import { apiSlice } from '../app/store/apiSlice';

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

export interface SectionDetailSubjectTeacherDto {
  facultyAssignmentId: string;
  staffId: string;
  employeeCode: string;
  fullName: string;
  avatarUrl: string | null;
  designation: string | null;
  assignmentRole: string;
  isActive: boolean;
  effectiveFrom: string;
}

export interface SectionDetailSubjectDto {
  academicYearGradeSubjectId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  subjectRequirement: string;
  weeklyPeriods: number | null;
  isAssigned: boolean;
  teachers: SectionDetailSubjectTeacherDto[];
}

export interface SectionDetailResponseDto {
  sectionId: string;
  academicYearGradeId: string;
  academicYearId: string;
  academicYearName: string;
  academicYearStatus: string;
  gradeId: string;
  gradeName: string;
  gradeCode: string;
  sectionName: string;
  roomNo: string | null;
  capacity: number | null;
  isActive: boolean;
  studentCount: number;
  subjectCount: number;
  assignedSubjectsCount: number;
  unassignedSubjectsCount: number;
  completionPercent: number;
  classTeacher: {
    staffId: string;
    employeeCode: string;
    fullName: string;
    avatarUrl: string | null;
    designation: string | null;
    department: string | null;
    email: string | null;
    phone: string | null;
    isActive: boolean;
  } | null;
  subjects: SectionDetailSubjectDto[];
  teachingSummary: Array<{
    id: string;
    subjectName: string;
    subjectCode: string | null;
    teacherName: string;
    employeeCode: string | null;
    assignmentType: 'Subject Teacher' | 'Class Teacher';
    assignmentRole: string | null;
    status: string;
  }>;
  alerts: Array<{ severity: 'warning' | 'info'; message: string }>;
}

export interface SectionStudentItemDto {
  enrollmentId: string;
  studentId: string;
  fullName: string;
  rollNumber: string | null;
  admissionNo: string;
  avatarUrl: string | null;
  enrollmentStatus: string;
  studentStatus: string;
}

export interface SectionStudentsResponseDto {
  items: SectionStudentItemDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface EligibleTeacherDto {
  staff_id: string;
  employee_code: string;
  full_name: string;
  designation?: string | null;
  department?: string | null;
  avatar_url?: string | null;
}

export const classroomDirectoryApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getClassroomDirectory: builder.query<
      ClassroomDirectoryResponseDto,
      { academicYearId?: string; gradeId?: string; sectionId?: string; search?: string } | void
    >({
      query: (params) => ({
        url: '/v1/academic/classroom-directory',
        params: params || undefined,
      }),
      transformResponse: (res: { data: ClassroomDirectoryResponseDto }) => res.data,
      providesTags: ['ClassroomDirectory'],
    }),

    getClassroomSectionDetail: builder.query<SectionDetailResponseDto, string>({
      query: (sectionId) => `/v1/academic/classroom-directory/sections/${sectionId}`,
      transformResponse: (res: { data: SectionDetailResponseDto }) => res.data,
      providesTags: (_res, _err, sectionId) => [
        'ClassroomDirectory',
        { type: 'ClassroomDirectory', id: sectionId },
      ],
    }),

    getClassroomSectionStudents: builder.query<
      SectionStudentsResponseDto,
      { sectionId: string; search?: string; page?: number; limit?: number }
    >({
      query: ({ sectionId, ...params }) => ({
        url: `/v1/academic/classroom-directory/sections/${sectionId}/students`,
        params,
      }),
      transformResponse: (res: { data: SectionStudentsResponseDto }) => res.data,
      providesTags: (_res, _err, { sectionId }) => [
        { type: 'ClassroomDirectory', id: `students-${sectionId}` },
      ],
    }),

    getEligibleTeachersForClassroom: builder.query<
      EligibleTeacherDto[],
      { search?: string } | void
    >({
      query: (params) => ({
        url: '/v1/academic/faculty-assignments/teachers',
        params: params || undefined,
      }),
      transformResponse: (res: { data: EligibleTeacherDto[] }) => res.data || [],
    }),

    assignSectionClassTeacher: builder.mutation<any, { sectionId: string; staffId: string | null }>(
      {
        query: ({ sectionId, staffId }) => ({
          url: `/v1/academic/sections/${sectionId}/class-teacher`,
          method: 'PATCH',
          body: { staff_id: staffId },
        }),
        invalidatesTags: (_res, _err, { sectionId }) => [
          'ClassroomDirectory',
          { type: 'ClassroomDirectory', id: sectionId },
        ],
      },
    ),

    assignSectionSubjectTeacher: builder.mutation<
      any,
      {
        section_id: string;
        academic_year_grade_subject_id: string;
        staff_id: string;
        assignment_role?: 'primary' | 'co_teacher' | 'lab_assistant';
      }
    >({
      query: (body) => ({
        url: '/v1/academic/faculty-assignments',
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, { section_id }) => [
        'ClassroomDirectory',
        { type: 'ClassroomDirectory', id: section_id },
      ],
    }),

    removeSectionSubjectTeacher: builder.mutation<
      any,
      { facultyAssignmentId: string; sectionId: string }
    >({
      query: ({ facultyAssignmentId }) => ({
        url: `/v1/academic/faculty-assignments/${facultyAssignmentId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _err, { sectionId }) => [
        'ClassroomDirectory',
        { type: 'ClassroomDirectory', id: sectionId },
      ],
    }),
  }),
});

export const {
  useGetClassroomDirectoryQuery,
  useGetClassroomSectionDetailQuery,
  useGetClassroomSectionStudentsQuery,
  useGetEligibleTeachersForClassroomQuery,
  useAssignSectionClassTeacherMutation,
  useAssignSectionSubjectTeacherMutation,
  useRemoveSectionSubjectTeacherMutation,
} = classroomDirectoryApi;
