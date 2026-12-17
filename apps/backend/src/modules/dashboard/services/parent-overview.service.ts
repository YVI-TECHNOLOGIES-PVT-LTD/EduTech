import prisma from '../../../lib/prismaClient';
import { UserAvatarService } from '../../user-management/services/user-avatar.service';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toSafeUuid(val?: string | null): string | null {
  if (!val || typeof val !== 'string') return null;
  return UUID_REGEX.test(val.trim()) ? val.trim() : null;
}

export interface DocumentSummaryItem {
  document_id: string;
  document_type_id: string;
  document_name: string;
  original_file_name?: string | null;
  mime_type?: string | null;
  file_size?: number | null;
  verify_status: string;
  verification_remarks?: string | null;
  uploaded_at: Date;
  verified_at?: Date | null;
  is_mandatory: boolean;
  storage_path?: string | null;
}

export interface DocumentStatsSummary {
  total_required: number;
  submitted: number;
  pending: number;
  verified: number;
  rejected: number;
  completion_status: 'Complete' | 'Action Needed' | 'In Review' | 'Submitted' | 'Not Started';
}

export interface ParentChildPlacementSummary {
  student_id: string;
  admission_no: string;
  first_name: string;
  last_name: string | null;
  full_name: string;
  status: string;
  academic_year_id: string | null;
  academic_year_name: string | null;
  grade_id: string | null;
  grade_name: string | null;
  grade_code: string | null;
  section_id: string | null;
  section_name: string | null;
  roll_number: string | null;
  enrollment_id: string | null;
  enrollment_status: string | null;
  application_id?: string | null;
  documents?: DocumentSummaryItem[];
  document_stats?: DocumentStatsSummary;
  photo_url?: string | null;
  dob?: string | null;
  gender?: string | null;
  nationality?: string | null;
  // Backward compatibility object for existing ParentDashboard.tsx
  student: {
    id: string;
    student_id: string;
    full_name: string;
    first_name: string;
    last_name: string | null;
    admission_no: string;
    student_code: string;
    status: string;
    academic_year_id: string | null;
    academic_year_name: string | null;
    grade_id: string | null;
    grade_name: string | null;
    grade_code: string | null;
    section_id: string | null;
    section_name: string | null;
    roll_number: string | null;
    enrollment_id: string | null;
    enrollment_status: string | null;
    attendance: Array<{ attendance_percentage: number }>;
    exam_stats: Array<{ percentage: number }>;
    faculty_assignments: any[];
  };
}

export interface ParentAdmissionApplicationSummary {
  id: string;
  application_id: string;
  application_number: string;
  status: string;
  student_name: string;
  grade_applied_for: string;
  academic_year_name: string;
  parent_email: string;
  created_at: Date;
  updated_at: Date;
  admission_no?: string | null;
  section_name?: string | null;
  documents?: DocumentSummaryItem[];
  document_stats?: DocumentStatsSummary;
  photo_url?: string | null;
}

export interface ParentOverviewResponse {
  children: ParentChildPlacementSummary[];
  admissions: ParentAdmissionApplicationSummary[];
}

/**
 * Deterministically select the current active enrollment for a student.
 * Prioritizes active enrollments within the current tenant and open/active academic years.
 */
export function selectCurrentEnrollment(enrollments: any[], orgId: string): any | null {
  if (!enrollments || enrollments.length === 0) return null;

  // Filter to ensure academic year belongs strictly to the current organization
  const tenantEnrollments = enrollments.filter((e) => {
    const ayOrgId = e.academic_year_grades?.academic_years?.org_id;
    return !ayOrgId || ayOrgId === orgId;
  });

  if (tenantEnrollments.length === 0) return null;
  if (tenantEnrollments.length === 1) return tenantEnrollments[0];

  // Prioritize enrollments where academic year is active/open (not closed or archived)
  const activeYearEnrollment = tenantEnrollments.find((e) => {
    const ayStatus = e.academic_year_grades?.academic_years?.status;
    return ayStatus && !['closed', 'archived'].includes(ayStatus);
  });

  if (activeYearEnrollment) return activeYearEnrollment;

  // Fallback to the latest enrollment by date
  return tenantEnrollments[0];
}

function computeDocumentSummary(
  docs: any[] = [],
  allDocTypes: any[] = [],
): { documents: DocumentSummaryItem[]; document_stats: DocumentStatsSummary } {
  const mappedDocs: DocumentSummaryItem[] = docs.map((d: any) => ({
    document_id: d.document_id,
    document_type_id: d.document_type_id,
    document_name: d.document_types?.document_name || d.original_file_name || 'Document',
    original_file_name: d.original_file_name || null,
    mime_type: d.mime_type || null,
    file_size: d.file_size ? Number(d.file_size) : null,
    verify_status: d.verify_status || 'pending',
    verification_remarks: d.verification_remarks || null,
    uploaded_at: d.uploaded_at,
    verified_at: d.verified_at || null,
    is_mandatory: Boolean(d.document_types?.is_mandatory),
    storage_path: d.storage_path || null,
  }));

  const mandatoryDocTypes = allDocTypes.filter((dt) => dt.is_mandatory);
  const totalRequired = mandatoryDocTypes.length || Math.max(mappedDocs.length, 1);
  const submitted = mappedDocs.length;
  const verified = mappedDocs.filter((d) => d.verify_status === 'verified').length;
  const pending = mappedDocs.filter((d) => d.verify_status === 'pending').length;
  const rejected = mappedDocs.filter(
    (d) => d.verify_status === 'rejected' || d.verify_status === 'resubmission_requested',
  ).length;

  let completionStatus: DocumentStatsSummary['completion_status'] = 'Not Started';
  if (rejected > 0) {
    completionStatus = 'Action Needed';
  } else if (verified >= totalRequired && totalRequired > 0) {
    completionStatus = 'Complete';
  } else if (pending > 0) {
    completionStatus = 'In Review';
  } else if (submitted > 0) {
    completionStatus = 'Submitted';
  }

  return {
    documents: mappedDocs,
    document_stats: {
      total_required: totalRequired,
      submitted,
      pending,
      verified,
      rejected,
      completion_status: completionStatus,
    },
  };
}

// In-memory 5-minute TTL cache for document types to avoid repeating static DB lookups
const docTypesCache = new Map<string, { data: any[]; timestamp: number }>();
const DOC_TYPES_CACHE_TTL_MS = 5 * 60 * 1000;

async function getCachedOrgDocTypes(safeOrgId: string) {
  const cached = docTypesCache.get(safeOrgId);
  if (cached && Date.now() - cached.timestamp < DOC_TYPES_CACHE_TTL_MS) {
    return cached.data;
  }
  const data = await prisma.document_types.findMany({
    where: { org_id: safeOrgId },
  });
  docTypesCache.set(safeOrgId, { data, timestamp: Date.now() });
  return data;
}

export class ParentOverviewService {
  /**
   * Retrieve authoritative parent overview data scoped by organization and authenticated user.
   * Enforces server-side authentication, account-hijacking protection, tenant isolation, and deduplication.
   */
  public static async getParentOverview(
    orgId: string,
    userId: string,
    userEmail?: string,
  ): Promise<ParentOverviewResponse> {
    const safeOrgId = toSafeUuid(orgId);
    if (!safeOrgId) {
      throw new Error('Organization context (org_id) is required');
    }

    const safeUserId = toSafeUuid(userId);
    const normalizedEmail = userEmail?.trim().toLowerCase() || null;

    // 1. Authoritative Parent Resolution:
    // User ID is primary. If user_id is provided, look up the parent bound to that user ID.
    let parent = null;
    if (safeUserId) {
      parent = await prisma.parents.findFirst({
        where: {
          org_id: safeOrgId,
          user_id: safeUserId,
        },
      });
    }

    // Safe email fallback: ONLY match an unlinked parent profile (user_id === null).
    // NEVER associate a user with a parent profile that already belongs to another user_id!
    if (!parent && normalizedEmail) {
      parent = await prisma.parents.findFirst({
        where: {
          org_id: safeOrgId,
          email: { equals: normalizedEmail, mode: 'insensitive' },
          user_id: null, // Hardening: prevent cross-account hijack
        },
        orderBy: { created_at: 'desc' },
      });
    }

    let targetStudentIds: string[] = [];

    if (parent) {
      // Find all linked students for this parent via student_parents
      const links = await prisma.student_parents.findMany({
        where: { parent_id: parent.parent_id },
        select: { student_id: true },
      });
      targetStudentIds = Array.from(
        new Set(links.map((l: { student_id: string }) => l.student_id)),
      );
    } else {
      // Fallback: Check if the authenticated user is a student account accessing their own dashboard
      if (safeUserId) {
        const studentSelf = await prisma.students.findFirst({
          where: {
            org_id: safeOrgId,
            user_id: safeUserId,
          },
          select: { student_id: true },
        });
        if (studentSelf) {
          targetStudentIds = [studentSelf.student_id];
        }
      }
    }

    let children: ParentChildPlacementSummary[] = [];
    const studentRecords: any[] = [];

    const orConditions: any[] = [];
    if (safeUserId) {
      orConditions.push({ created_by: safeUserId });
    }
    if (parent) {
      orConditions.push({ leads: { parent_id: parent.parent_id } });
    }
    if (normalizedEmail) {
      orConditions.push({
        leads: {
          contact_email: { equals: normalizedEmail, mode: 'insensitive' },
          // Prevent exposing leads assigned to a different parent record
          ...(parent
            ? { OR: [{ parent_id: parent.parent_id }, { parent_id: null }] }
            : { parent_id: null }),
        },
      });
    }

    // Parallel Concurrent Execution: Fetch doc types, student records, and raw admissions simultaneously
    const [orgDocTypes, records, rawActiveApplications] = await Promise.all([
      getCachedOrgDocTypes(safeOrgId),
      targetStudentIds.length > 0
        ? prisma.students.findMany({
            where: {
              student_id: { in: targetStudentIds },
              org_id: safeOrgId, // Strict tenant boundary enforcement
            },
            select: {
              student_id: true,
              org_id: true,
              admission_no: true,
              first_name: true,
              last_name: true,
              status: true,
              application_id: true,
              dob: true,
              gender: true,
              nationality: true,
              student_enrollments: {
                where: { status: 'active' },
                select: {
                  enrollment_id: true,
                  section_id: true,
                  academic_year_grade_id: true,
                  roll_number: true,
                  status: true,
                  enrollment_date: true,
                  created_at: true,
                  academic_year_grades: {
                    select: {
                      academic_year_grade_id: true,
                      academic_years: {
                        select: {
                          academic_year_id: true,
                          academic_year_name: true,
                          status: true,
                          org_id: true,
                        },
                      },
                      grades: {
                        select: {
                          grade_id: true,
                          grade_name: true,
                          grade_code: true,
                        },
                      },
                    },
                  },
                  sections: {
                    select: {
                      section_id: true,
                      section_name: true,
                    },
                  },
                },
                orderBy: [{ enrollment_date: 'desc' }, { created_at: 'desc' }],
              },
              users_students_user_idTousers: {
                select: {
                  avatar_url: true,
                },
              },
              admissions_applications: {
                select: {
                  application_id: true,
                  admission_documents: {
                    select: {
                      document_id: true,
                      document_type_id: true,
                      original_file_name: true,
                      mime_type: true,
                      file_size: true,
                      verify_status: true,
                      verification_remarks: true,
                      uploaded_at: true,
                      verified_at: true,
                      storage_path: true,
                      document_types: {
                        select: {
                          document_name: true,
                          is_mandatory: true,
                        },
                      },
                    },
                    orderBy: { uploaded_at: 'desc' },
                  },
                },
              },
            },
            orderBy: [{ first_name: 'asc' }, { last_name: 'asc' }],
          })
        : Promise.resolve([]),
      orConditions.length > 0
        ? prisma.admissions_applications.findMany({
            where: {
              org_id: safeOrgId,
              OR: orConditions,
              status: {
                notIn: ['rejected', 'withdrawn'],
              },
              students: null, // Layer 1: Exclude provisioned students via relation
            },
            include: {
              leads: {
                include: {
                  academic_year_grades: {
                    include: {
                      grades: true,
                      academic_years: true,
                    },
                  },
                },
              },
              academic_years: true,
              admission_documents: {
                include: {
                  document_types: true,
                },
                orderBy: { uploaded_at: 'desc' },
              },
            },
            orderBy: { created_at: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    studentRecords.push(...records);

    children = await Promise.all(
      records.map(async (student) => {
        const activeEnrollment = selectCurrentEnrollment(student.student_enrollments, safeOrgId);
        const ayg = activeEnrollment?.academic_year_grades;
        const academicYear = ayg?.academic_years;
        const grade = ayg?.grades;
        const section = activeEnrollment?.sections;

        const fullName = `${student.first_name} ${student.last_name || ''}`.trim();
        const academicYearName = academicYear?.academic_year_name || null;
        const gradeName = grade?.grade_name || null;
        const gradeCode = grade?.grade_code || null;
        const sectionName = section?.section_name || null;
        const rollNumber = activeEnrollment?.roll_number || null;
        const enrollmentStatus = activeEnrollment?.status || null;

        const rawStudentAvatar = (student as any).users_students_user_idTousers?.avatar_url || null;
        const photoUrl = await UserAvatarService.resolveStudentPhotoUrl({
          avatarPath: rawStudentAvatar,
          applicationId: student.application_id,
          studentId: student.student_id,
        });

        const docSummary = computeDocumentSummary(
          (student as any).admissions_applications?.admission_documents || [],
          orgDocTypes,
        );

        return {
          student_id: student.student_id,
          admission_no: student.admission_no || '',
          first_name: student.first_name,
          last_name: student.last_name,
          full_name: fullName,
          status: student.status,
          academic_year_id: academicYear?.academic_year_id || null,
          academic_year_name: academicYearName,
          grade_id: grade?.grade_id || null,
          grade_name: gradeName,
          grade_code: gradeCode,
          section_id: section?.section_id || null,
          section_name: sectionName,
          roll_number: rollNumber,
          enrollment_id: activeEnrollment?.enrollment_id || null,
          enrollment_status: enrollmentStatus,
          application_id: student.application_id || null,
          documents: docSummary.documents,
          document_stats: docSummary.document_stats,
          photo_url: photoUrl,
          avatar_url: photoUrl,
          avatarUrl: photoUrl,
          profileImage: UserAvatarService.formatProfileImage(photoUrl),
          dob: student.dob ? student.dob.toISOString().split('T')[0] : null,
          gender: student.gender || null,
          nationality: student.nationality || null,
          student: {
            id: student.student_id,
            student_id: student.student_id,
            full_name: fullName,
            first_name: student.first_name,
            last_name: student.last_name,
            admission_no: student.admission_no || '',
            student_code: student.admission_no || '', // preserved backward-compatible alias
            status: student.status,
            academic_year_id: academicYear?.academic_year_id || null,
            academic_year_name: academicYearName,
            grade_id: grade?.grade_id || null,
            grade_name: gradeName,
            grade_code: gradeCode,
            section_id: section?.section_id || null,
            section_name: sectionName,
            roll_number: rollNumber,
            enrollment_id: activeEnrollment?.enrollment_id || null,
            enrollment_status: enrollmentStatus,
            photo_url: photoUrl,
            avatar_url: photoUrl,
            avatarUrl: photoUrl,
            profileImage: UserAvatarService.formatProfileImage(photoUrl),
            attendance: [],
            exam_stats: [],
            faculty_assignments: [],
          },
        };
      }),
    );

    // In-memory Layer 2 Deduplication: filter out any application belonging to an enrolled student
    const enrolledAppIds = new Set(
      studentRecords.map((s) => s.application_id).filter((id): id is string => Boolean(id)),
    );
    const activeApplications = rawActiveApplications.filter(
      (app: any) => !enrolledAppIds.has(app.application_id),
    );

    const admissions: ParentAdmissionApplicationSummary[] = await Promise.all(
      activeApplications.map(async (app) => {
        const lead = app.leads;
        const studentName = lead
          ? `${lead.student_first_name} ${lead.student_last_name || ''}`.trim()
          : 'Applicant';
        const gradeName =
          lead?.academic_year_grades?.grades?.grade_name || lead?.curriculum_preference || '';
        const academicYearName =
          app.academic_years?.academic_year_name ||
          lead?.academic_year_grades?.academic_years?.academic_year_name ||
          '';

        const photoUrl = await UserAvatarService.resolveStudentPhotoUrl({
          applicationId: app.application_id,
        });

        const docSummary = computeDocumentSummary(app.admission_documents || [], orgDocTypes);

        return {
          id: app.application_id,
          application_id: app.application_id,
          application_number: app.application_number,
          status: app.status.toLowerCase(),
          student_name: studentName,
          grade_applied_for: gradeName,
          academic_year_name: academicYearName,
          parent_email: lead?.contact_email || normalizedEmail || '',
          created_at: app.created_at,
          updated_at: app.updated_at,
          admission_no: null,
          section_name: null,
          documents: docSummary.documents,
          document_stats: docSummary.document_stats,
          photo_url: photoUrl,
          avatar_url: photoUrl,
          avatarUrl: photoUrl,
          profileImage: UserAvatarService.formatProfileImage(photoUrl),
        };
      }),
    );

    return {
      children,
      admissions,
    };
  }
}

export default ParentOverviewService;
