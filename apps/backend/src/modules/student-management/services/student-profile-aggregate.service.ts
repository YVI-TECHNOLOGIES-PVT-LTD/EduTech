import prisma from '../../../lib/prismaClient';
import { StudentNotFoundError } from '../errors/student.errors';
import { StudentDocumentService } from './student-document.service';
import { UserAvatarService } from '../../user-management/services/user-avatar.service';
import { StudentLedgerService } from '../../fees/services/StudentLedgerService';
import {
  INSTITUTIONAL_CONSENT_DEFINITIONS,
  StudentOnboardingWorkflowService,
} from '../../admission-management/services/student-onboarding-workflow.service';

const FINANCE_VIEW_ROLES = new Set([
  'ADMIN',
  'ORG_ADMIN',
  'SUPERADMIN',
  'SUPER_ADMIN',
  'FINANCE_ADMIN',
  'ACCOUNTANT',
  'BURSAR',
]);

const SENSITIVE_PII_ROLES = new Set([
  'ADMIN',
  'ORG_ADMIN',
  'SUPERADMIN',
  'SUPER_ADMIN',
  'ADMISSION_OFFICER',
  'FRONT_OFFICE',
  'PARENT',
  'STUDENT',
]);

export interface CompleteStudentProfileOptions {
  roles?: string[];
  permissions?: string[];
}

export class StudentProfileAggregateService {
  static async getCompleteProfile(studentId: string, options: CompleteStudentProfileOptions = {}) {
    const normalizedRoles = (options.roles || []).map((r) => String(r).toUpperCase());
    const normalizedPerms = new Set(
      (options.permissions || []).map((p) => String(p).toLowerCase()),
    );

    const canViewFinance =
      normalizedRoles.some((r) => FINANCE_VIEW_ROLES.has(r)) ||
      normalizedPerms.has('fees.view') ||
      normalizedPerms.has('fees.payment.view') ||
      normalizedPerms.has('fees.dashboard.view');

    const canViewSensitivePii = normalizedRoles.some((r) => SENSITIVE_PII_ROLES.has(r));

    const student = await prisma.students.findUnique({
      where: { student_id: studentId },
      include: {
        organizations: {
          select: {
            org_id: true,
            org_name: true,
            org_code: true,
          },
        },
        users_students_user_idTousers: {
          select: {
            avatar_url: true,
            email: true,
          },
        },
        student_enrollments: {
          include: {
            sections: {
              select: {
                section_id: true,
                section_name: true,
                room_no: true,
              },
            },
            academic_year_grades: {
              include: {
                academic_years: {
                  select: {
                    academic_year_id: true,
                    academic_year_name: true,
                    status: true,
                    start_date: true,
                    end_date: true,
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
            student_fee_assignments: {
              where: { status: 'active' },
              take: 1,
              include: {
                fee_structures: {
                  select: {
                    fee_structure_id: true,
                    name: true,
                  },
                },
              },
            },
          },
          orderBy: [{ enrollment_date: 'desc' }, { created_at: 'desc' }],
        },
        student_parents: {
          include: {
            parents: {
              include: {
                users_parents_user_idTousers: {
                  select: {
                    email: true,
                    avatar_url: true,
                  },
                },
              },
            },
          },
          orderBy: [{ is_primary_contact: 'desc' }, { created_at: 'asc' }],
        },
        student_address_links: {
          include: {
            addresses: {
              include: {
                countries: {
                  select: {
                    country_name: true,
                    country_code: true,
                  },
                },
              },
            },
          },
          orderBy: [{ is_primary: 'desc' }, { created_at: 'asc' }],
        },
        student_emergency_contacts: {
          orderBy: [{ priority: 'asc' }, { created_at: 'asc' }],
        },
        student_consent_responses: {
          include: {
            consent_form_definitions: {
              select: {
                consent_form_id: true,
                form_name: true,
                form_version: true,
                is_mandatory: true,
              },
            },
            parents: {
              select: {
                parent_id: true,
                first_name: true,
                last_name: true,
              },
            },
          },
          orderBy: { responded_at: 'desc' },
        },
        student_documents: {
          where: { is_current: true },
          include: {
            document_types: {
              select: {
                document_type_id: true,
                document_name: true,
                is_mandatory: true,
              },
            },
            documents: {
              select: {
                document_id: true,
                original_file_name: true,
                mime_type: true,
                file_size: true,
                uploaded_at: true,
              },
            },
            users: {
              select: {
                email: true,
              },
            },
          },
          orderBy: { created_at: 'desc' },
        },
        admissions_applications: {
          include: {
            academic_years: {
              select: {
                academic_year_id: true,
                academic_year_name: true,
              },
            },
            leads: {
              select: {
                student_first_name: true,
                student_last_name: true,
                contact_email: true,
                contact_phone: true,
              },
            },
            admission_decisions: true,
            admission_fee_payments: true,
          },
        },
      },
    });

    if (!student) {
      throw new StudentNotFoundError(studentId);
    }

    const rawAvatar = student.users_students_user_idTousers?.avatar_url || null;
    const [photoUrl, admissionDocsSummary, financeData, onboardingRecord] = await Promise.all([
      UserAvatarService.resolveStudentPhotoUrl({
        avatarPath: rawAvatar,
        applicationId: student.application_id,
        studentId: student.student_id,
      }).catch(() => null),
      student.application_id
        ? StudentDocumentService.getStudentDocumentsSummary(
            student.org_id,
            student.student_id,
            student.application_id,
          ).catch(() => null)
        : Promise.resolve(null),
      canViewFinance
        ? this.loadFinanceSummary(student.org_id, student.student_id)
        : Promise.resolve(null),
      student.application_id
        ? StudentOnboardingWorkflowService.getLatestRecord(student.application_id).catch(() => null)
        : Promise.resolve(null),
    ]);

    // Map enrollments & resolve current vs historical
    const mappedEnrollments = (student.student_enrollments || []).map((e: any) => ({
      enrollment_id: e.enrollment_id,
      academic_year_id: e.academic_year_grades?.academic_years?.academic_year_id || null,
      academic_year_name: e.academic_year_grades?.academic_years?.academic_year_name || null,
      is_active_academic_year: e.academic_year_grades?.academic_years?.status === 'active',
      academic_year_grade_id: e.academic_year_grade_id,
      grade_id: e.academic_year_grades?.grades?.grade_id || null,
      grade_name: e.academic_year_grades?.grades?.grade_name || null,
      section_id: e.section_id || null,
      section_name: e.sections?.section_name || null,
      room_no: e.sections?.room_no || null,
      roll_number: e.roll_number || null,
      enrollment_date: e.enrollment_date ? new Date(e.enrollment_date).toISOString() : null,
      exit_date: e.exit_date ? new Date(e.exit_date).toISOString() : null,
      status: e.status,
      confirmation_status: e.confirmation_status,
      confirmed_at: e.confirmed_at ? new Date(e.confirmed_at).toISOString() : null,
      remarks: e.remarks || null,
      fee_structure_name: e.student_fee_assignments?.[0]?.fee_structures?.name || null,
    }));

    const currentEnrollment =
      mappedEnrollments.find((e: any) => e.status === 'active' && e.is_active_academic_year) ||
      mappedEnrollments.find((e: any) => e.status === 'active') ||
      mappedEnrollments[0] ||
      null;

    const historicalEnrollments = mappedEnrollments.filter(
      (e: any) => !currentEnrollment || e.enrollment_id !== currentEnrollment.enrollment_id,
    );

    // Deduplicate addresses by address_id while preserving all linked address_types
    const addressMap = new Map<
      string,
      {
        address_id: string;
        address_types: string[];
        is_primary: boolean;
        address_line_1: string;
        address_line_2: string | null;
        locality: string | null;
        city: string;
        district: string | null;
        state: string | null;
        postal_code: string | null;
        country: string | null;
      }
    >();

    for (const link of student.student_address_links || []) {
      const addr = link.addresses;
      if (!addr) continue;
      const existing = addressMap.get(addr.address_id);
      if (existing) {
        if (!existing.address_types.includes(link.address_type)) {
          existing.address_types.push(link.address_type);
        }
        existing.is_primary = existing.is_primary || Boolean(link.is_primary);
      } else {
        addressMap.set(addr.address_id, {
          address_id: addr.address_id,
          address_types: [link.address_type],
          is_primary: Boolean(link.is_primary),
          address_line_1: addr.address_line_1,
          address_line_2: addr.address_line_2 || null,
          locality: addr.locality || null,
          city: addr.city,
          district: addr.district || null,
          state: addr.state || null,
          postal_code: addr.postal_code || null,
          country: addr.countries?.country_name || null,
        });
      }
    }

    const draftStudent = onboardingRecord?.draft?.student || {};
    const draftAddress = onboardingRecord?.draft?.address || {};
    const draftEmergency = onboardingRecord?.draft?.emergency_contact || {};

    const resolvedOnboardingStatus =
      student.onboarding_status && student.onboarding_status !== 'not_started'
        ? student.onboarding_status
        : onboardingRecord?.confirmation_status === 'confirmed'
          ? 'completed'
          : onboardingRecord?.onboarding_status || student.onboarding_status || 'not_started';

    const resolvedOnboardingStartedAt = student.onboarding_started_at
      ? new Date(student.onboarding_started_at).toISOString()
      : onboardingRecord?.started_at || null;
    const resolvedOnboardingSubmittedAt = student.onboarding_submitted_at
      ? new Date(student.onboarding_submitted_at).toISOString()
      : onboardingRecord?.submitted_at || null;
    const resolvedOnboardingCompletedAt = student.onboarding_completed_at
      ? new Date(student.onboarding_completed_at).toISOString()
      : onboardingRecord?.completed_at || null;

    // Fallback to onboarding draft address if relational student_address_links is empty
    if (addressMap.size === 0 && draftAddress.residential_line1) {
      const types =
        draftAddress.same_as_permanent !== false ? ['residential', 'permanent'] : ['residential'];
      addressMap.set('onboarding-residential', {
        address_id: 'onboarding-residential',
        address_types: types,
        is_primary: true,
        address_line_1: draftAddress.residential_line1,
        address_line_2: null,
        locality: null,
        city: draftAddress.residential_city || '',
        district: null,
        state: draftAddress.residential_state || null,
        postal_code: draftAddress.residential_postal_code || null,
        country: draftAddress.residential_country || null,
      });
      if (draftAddress.same_as_permanent === false && draftAddress.permanent_line1) {
        addressMap.set('onboarding-permanent', {
          address_id: 'onboarding-permanent',
          address_types: ['permanent'],
          is_primary: false,
          address_line_1: draftAddress.permanent_line1,
          address_line_2: null,
          locality: null,
          city: draftAddress.permanent_city || '',
          district: null,
          state: draftAddress.permanent_state || null,
          postal_code: draftAddress.permanent_postal_code || null,
          country: draftAddress.permanent_country || null,
        });
      }
    }

    const mappedEmergencyContacts =
      (student.student_emergency_contacts || []).length > 0
        ? (student.student_emergency_contacts || []).map((ec: any) => ({
            emergency_contact_id: ec.emergency_contact_id,
            contact_name: ec.contact_name,
            relationship: ec.relationship || null,
            phone: ec.phone,
            alternate_phone: ec.alternate_phone || null,
            priority: ec.priority,
            is_primary: ec.priority === 1,
            pickup_authorized: Boolean(ec.pickup_authorized),
          }))
        : draftEmergency.contact_name && draftEmergency.phone
          ? [
              {
                emergency_contact_id: 'onboarding-emergency-1',
                contact_name: draftEmergency.contact_name,
                relationship: draftEmergency.relationship || null,
                phone: draftEmergency.phone,
                alternate_phone: draftEmergency.alternate_phone || null,
                priority: 1,
                is_primary: true,
                pickup_authorized: true,
              },
            ]
          : [];

    const primaryParentRow = (student.student_parents || [])[0]?.parents;
    const primaryParentFullName = primaryParentRow
      ? [primaryParentRow.first_name, primaryParentRow.last_name].filter(Boolean).join(' ').trim()
      : null;

    const mappedConsents =
      (student.student_consent_responses || []).length > 0
        ? (student.student_consent_responses || []).map((c: any) => {
            const respParent = c.parents
              ? [c.parents.first_name, c.parents.last_name].filter(Boolean).join(' ').trim()
              : null;
            return {
              consent_response_id: c.consent_response_id,
              form_name: c.consent_form_definitions?.form_name || 'Consent Form',
              form_version: c.consent_form_definitions?.form_version || null,
              is_mandatory: Boolean(c.consent_form_definitions?.is_mandatory),
              response: c.response,
              responded_at: c.responded_at ? new Date(c.responded_at).toISOString() : null,
              respondent_parent_name: respParent,
              response_notes: c.response_notes || null,
            };
          })
        : (onboardingRecord?.consent_responses || []).map((cr: any, idx: number) => {
            const def = INSTITUTIONAL_CONSENT_DEFINITIONS.find(
              (d) => d.consent_key === cr.consent_key,
            );
            return {
              consent_response_id: `${cr.consent_key}-${idx}`,
              form_name: def?.title || cr.consent_key,
              form_version: cr.version || def?.version || null,
              is_mandatory: def ? Boolean(def.is_mandatory) : true,
              response: cr.choice || 'agree',
              responded_at: cr.responded_at || null,
              respondent_parent_name: primaryParentFullName,
              response_notes: null,
            };
          });

    const firstName =
      student.first_name || student.admissions_applications?.leads?.student_first_name || '';
    const lastName =
      student.last_name || student.admissions_applications?.leads?.student_last_name || null;
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();

    const app = student.admissions_applications;
    const decision = app?.admission_decisions;
    const appFee = app?.admission_fee_payments;

    // Combine SIS student_documents + admission_documents without exposing raw storage_path
    const sisDocs = (student.student_documents || []).map((sd: any) => ({
      source: 'SIS' as const,
      document_id: sd.document_id,
      document_type_id: sd.document_type_id,
      document_name: sd.document_types?.document_name || 'Document',
      is_mandatory: Boolean(sd.document_types?.is_mandatory),
      original_file_name: sd.documents?.original_file_name || null,
      mime_type: sd.documents?.mime_type || null,
      file_size:
        sd.documents?.file_size !== null && sd.documents?.file_size !== undefined
          ? Number(sd.documents.file_size)
          : null,
      uploaded_at: sd.documents?.uploaded_at
        ? new Date(sd.documents.uploaded_at).toISOString()
        : null,
      verify_status: sd.verification_status,
      verification_remarks: sd.verification_remarks || null,
      verified_by_name: sd.users?.email || null,
      verified_at: sd.verified_at ? new Date(sd.verified_at).toISOString() : null,
    }));

    return {
      student_id: student.student_id,
      org_id: student.org_id,
      permanent_student_id: student.admission_no || null,
      admission_no: student.admission_no || null,
      full_name: fullName,
      first_name: firstName,
      last_name: lastName,
      status: student.status,
      photo_url: photoUrl,
      campus_name: student.organizations?.org_name || null,
      campus_code: student.organizations?.org_code || null,

      personal: {
        full_legal_name: fullName,
        preferred_name: null, // Not in current SIS schema
        dob:
          canViewSensitivePii && (student.dob || draftStudent.dob)
            ? new Date(student.dob || draftStudent.dob!).toISOString().slice(0, 10)
            : null,
        gender: student.gender || draftStudent.gender || null,
        blood_group: draftStudent.blood_group || null,
        nationality: canViewSensitivePii
          ? student.nationality || draftStudent.nationality || app?.nationality || null
          : null,
        religion: null, // Not in current SIS schema
        primary_language: null, // Not in current SIS schema
        account_email: canViewSensitivePii
          ? student.users_students_user_idTousers?.email || null
          : null,
      },

      current_academic: currentEnrollment,
      academic_history: historicalEnrollments,
      all_enrollments: mappedEnrollments,

      parents: (student.student_parents || []).map((sp: any) => {
        const p = sp.parents;
        const pName = [p?.first_name, p?.last_name].filter(Boolean).join(' ').trim();
        return {
          parent_id: sp.parent_id,
          full_name: pName || 'Parent / Guardian',
          first_name: p?.first_name || '',
          last_name: p?.last_name || null,
          relationship: sp.relationship,
          is_primary_guardian: Boolean(sp.is_primary_contact),
          phone: p?.phone || null,
          alternate_phone: null, // Not in current parents schema
          email: p?.email || p?.users_parents_user_idTousers?.email || null,
          occupation: p?.occupation || null,
          preferred_communication_method: null, // Not in current parents schema
        };
      }),

      addresses: Array.from(addressMap.values()),

      emergency_contacts: mappedEmergencyContacts,

      admission: app
        ? {
            application_id: app.application_id,
            application_number: app.application_number,
            application_status: app.status,
            application_date: app.application_date
              ? new Date(app.application_date).toISOString().slice(0, 10)
              : null,
            academic_year_name: app.academic_years?.academic_year_name || null,
            admission_date: student.admission_date
              ? new Date(student.admission_date).toISOString().slice(0, 10)
              : null,
            decision_status: decision?.decision_status || null,
            decision_date: decision?.decision_date
              ? new Date(decision.decision_date).toISOString().slice(0, 10)
              : null,
            offer_response_status: decision?.offer_response_status || null,
            offer_sent_at: decision?.offer_sent_at
              ? new Date(decision.offer_sent_at).toISOString()
              : null,
            offer_accepted_at: decision?.offer_accepted_at
              ? new Date(decision.offer_accepted_at).toISOString()
              : null,
            scholarship_percentage: decision?.scholarship_percentage
              ? Number(decision.scholarship_percentage)
              : null,
            onboarding_status: resolvedOnboardingStatus,
            onboarding_started_at: resolvedOnboardingStartedAt,
            onboarding_submitted_at: resolvedOnboardingSubmittedAt,
            onboarding_completed_at: resolvedOnboardingCompletedAt,
            admission_fee: appFee
              ? {
                  amount: Number(appFee.amount),
                  payment_status: appFee.payment_status,
                  paid_at: appFee.payment_date ? new Date(appFee.payment_date).toISOString() : null,
                }
              : null,
            previous_school: {
              name: app.previous_school_name || null,
              board: app.previous_school_board || null,
              grade: app.previous_grade || null,
              year: app.previous_school_year || null,
              address: app.previous_school_address || null,
            },
          }
        : null,

      documents: {
        admission_documents: admissionDocsSummary?.documents || [],
        admission_completion: admissionDocsSummary?.completion || null,
        sis_documents: sisDocs,
      },

      consents: mappedConsents,

      finance: canViewFinance
        ? financeData
        : { authorized: false, summary: null, upcoming_dues: [], recent_transactions: [] },

      permissions: {
        can_view_finance: canViewFinance,
        can_view_sensitive_pii: canViewSensitivePii,
      },

      unavailable_sis_fields: [
        'blood_group',
        'preferred_name',
        'religion',
        'primary_language',
        'medical_conditions',
        'allergies',
      ],
    };
  }

  private static async loadFinanceSummary(orgId: string, studentId: string) {
    try {
      const [ledger, dues, transactions] = await Promise.all([
        StudentLedgerService.getStudentLedgerSummary(orgId, studentId).catch(() => null),
        prisma.student_charge_dues.findMany({
          where: {
            student_charges: { student_id: studentId, status: 'active' },
            status: { in: ['pending', 'partially_paid', 'overdue'] },
          },
          include: {
            student_charges: {
              include: { fee_components: { select: { component_name: true } } },
            },
            installment_plan_terms: { select: { term_name: true } },
          },
          orderBy: { due_date: 'asc' },
          take: 10,
        }),
        prisma.payment_transactions.findMany({
          where: {
            payment_orders: {
              student_id: studentId,
            },
          },
          select: {
            payment_transaction_id: true,
            amount: true,
            currency_code: true,
            payment_method: true,
            status: true,
            transaction_date: true,
            created_at: true,
            payment_orders: {
              select: {
                order_reference: true,
              },
            },
          },
          orderBy: { created_at: 'desc' },
          take: 10,
        }),
      ]);

      return {
        authorized: true,
        fee_structure_name: (ledger as any)?.student?.enrollment?.fee_structure_name || null,
        summary: ledger?.summary || null,
        upcoming_dues: dues.map((d: any) => ({
          student_charge_due_id: d.student_charge_due_id,
          component_name: d.student_charges?.fee_components?.component_name || 'Fee Due',
          term_name: d.installment_plan_terms?.term_name || null,
          due_date: d.due_date ? new Date(d.due_date).toISOString().slice(0, 10) : null,
          amount_due: Number(d.amount_due),
          status: d.status,
        })),
        recent_transactions: transactions.map((t: any) => ({
          payment_transaction_id: t.payment_transaction_id,
          amount: Number(t.amount),
          currency_code: t.currency_code,
          payment_method: t.payment_method,
          status: t.status,
          paid_at: t.transaction_date
            ? new Date(t.transaction_date).toISOString()
            : t.created_at
              ? new Date(t.created_at).toISOString()
              : null,
          receipt_number: t.payment_orders?.order_reference || null,
          receipt_available: t.status === 'success',
        })),
      };
    } catch {
      return {
        authorized: true,
        summary: null,
        upcoming_dues: [],
        recent_transactions: [],
      };
    }
  }
}
