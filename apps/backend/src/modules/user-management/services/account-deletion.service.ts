import prisma from '../../../lib/prismaClient';
import {
  concern_status,
  helpdesk_history_action,
  helpdesk_history_actor_type,
  helpdesk_message_type,
  helpdesk_priority,
  helpdesk_ticket_type,
} from '@prisma/client';

export type AccountDeletionStatus =
  'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

const ACCOUNT_DELETION_CATEGORY_NAME = 'Account Deletion Request';

export interface AccountDependenciesSummary {
  userId: string;
  organizationId: string;
  organizationName: string;
  fullName: string;
  email: string;
  phone: string;
  accountStatus: string;
  roles: string[];
  isParent: boolean;
  isStudent: boolean;
  isStaff: boolean;
  isOrganizationAdmin: boolean;
  linkedStudents: Array<{
    studentId: string;
    name: string;
    admissionNo: string;
    relationship: string;
    isPrimaryContact: boolean;
  }>;
  linkedParentsCount: number;
  retentionObligations: string[];
  safeguardNotices: string[];
}

export interface DeletionAuditEntry {
  id: string;
  actionType: string;
  workflowStatus: AccountDeletionStatus;
  actorUserId: string | null;
  actorName: string | null;
  note: string | null;
  actionAt: string;
}

export interface AccountDeletionRequestDto {
  id: string;
  reference: string;
  userId: string;
  organizationId: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string;
  requesterRoles: string[];
  reason: string | null;
  status: AccountDeletionStatus;
  requestedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  rejectionReason: string | null;
  adminNotes: string | null;
  dependencies?: AccountDependenciesSummary;
  auditTrail: DeletionAuditEntry[];
}

function toReference(ticketId: string): string {
  return `DEL-${ticketId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

function mapStatusToConcernStatus(status: AccountDeletionStatus): concern_status {
  switch (status) {
    case 'PENDING':
      return concern_status.open;
    case 'UNDER_REVIEW':
      return concern_status.in_progress;
    case 'APPROVED':
    case 'COMPLETED':
      return concern_status.resolved;
    case 'REJECTED':
    case 'CANCELLED':
      return concern_status.closed;
  }
}

function mapStatusToHistoryAction(status: AccountDeletionStatus): helpdesk_history_action {
  switch (status) {
    case 'APPROVED':
    case 'COMPLETED':
      return helpdesk_history_action.resolved;
    case 'REJECTED':
    case 'CANCELLED':
      return helpdesk_history_action.closed;
    default:
      return helpdesk_history_action.status_changed;
  }
}

function extractWorkflowState(ticket: any): {
  status: AccountDeletionStatus;
  reason: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  rejectionReason: string | null;
  adminNotes: string | null;
  auditTrail: DeletionAuditEntry[];
} {
  const history = Array.isArray(ticket.helpdesk_ticket_history)
    ? [...ticket.helpdesk_ticket_history].sort(
        (a, b) => new Date(a.action_at).getTime() - new Date(b.action_at).getTime(),
      )
    : [];

  let status: AccountDeletionStatus = 'PENDING';
  let reason: string | null = null;
  let reviewedAt: string | null = null;
  let reviewedBy: string | null = null;
  let reviewedByName: string | null = null;
  let completedAt: string | null = null;
  let cancelledAt: string | null = null;
  let rejectionReason: string | null = null;
  let adminNotes: string | null = null;

  const auditTrail: DeletionAuditEntry[] = history.map((entry: any) => {
    const val = (
      entry.new_value && typeof entry.new_value === 'object' ? entry.new_value : {}
    ) as Record<string, any>;
    if (val.workflowStatus) {
      status = val.workflowStatus as AccountDeletionStatus;
    }
    if (typeof val.reason === 'string' && !reason) {
      reason = val.reason;
    }
    if (val.reviewedAt) reviewedAt = String(val.reviewedAt);
    if (val.reviewedBy) reviewedBy = String(val.reviewedBy);
    if (val.reviewedByName) reviewedByName = String(val.reviewedByName);
    if (val.completedAt) completedAt = String(val.completedAt);
    if (val.cancelledAt) cancelledAt = String(val.cancelledAt);
    if (typeof val.rejectionReason === 'string') rejectionReason = val.rejectionReason;
    if (typeof val.adminNotes === 'string') adminNotes = val.adminNotes;

    const actorUser = entry.users_helpdesk_ticket_history_org_id_action_byTousers;
    const actorName = actorUser
      ? `${actorUser.first_name || ''} ${actorUser.last_name || ''}`.trim() || actorUser.email
      : null;

    return {
      id: entry.ticket_history_id,
      actionType: entry.action_type,
      workflowStatus: (val.workflowStatus as AccountDeletionStatus) || status,
      actorUserId: entry.action_by || null,
      actorName,
      note:
        (val.note as string) || (val.rejectionReason as string) || (val.reason as string) || null,
      actionAt: new Date(entry.action_at).toISOString(),
    };
  });

  if (!reason && Array.isArray(ticket.helpdesk_messages)) {
    const initialMsg = ticket.helpdesk_messages.find(
      (m: any) => m.message_type === helpdesk_message_type.initial_description,
    );
    if (initialMsg?.content) {
      const match = String(initialMsg.content).match(/Reason:\s*(.+)/i);
      if (match) {
        reason = match[1].trim();
      }
    }
  }

  return {
    status,
    reason,
    reviewedAt,
    reviewedBy,
    reviewedByName,
    completedAt,
    cancelledAt,
    rejectionReason,
    adminNotes,
    auditTrail,
  };
}

export class AccountDeletionService {
  static async ensureCategory(orgId: string, actorUserId: string) {
    const existing = await prisma.helpdesk_categories.findFirst({
      where: {
        org_id: orgId,
        category_name: ACCOUNT_DELETION_CATEGORY_NAME,
      },
    });
    if (existing) return existing;

    return prisma.helpdesk_categories.create({
      data: {
        org_id: orgId,
        category_name: ACCOUNT_DELETION_CATEGORY_NAME,
        description: 'Auditable user account deletion and data retention review requests.',
        is_active: true,
        display_order: 99,
        created_by: actorUserId,
        updated_by: actorUserId,
      },
    });
  }

  static async inspectAccountDependencies(
    orgId: string,
    userId: string,
  ): Promise<AccountDependenciesSummary> {
    const user = await prisma.users.findFirst({
      where: { user_id: userId, org_id: orgId },
      include: {
        organizations_users_org_idToorganizations: {
          select: { org_id: true, org_name: true },
        },
        user_roles_user_roles_user_idTousers: {
          include: {
            roles: { select: { role_name: true } },
          },
        },
        parents_parents_user_idTousers: {
          include: {
            student_parents: {
              include: {
                students: {
                  select: {
                    student_id: true,
                    admission_no: true,
                    first_name: true,
                    last_name: true,
                  },
                },
              },
            },
          },
        },
        students_students_user_idTousers: {
          include: {
            student_parents: true,
          },
        },
        staff_staff_user_idTousers: {
          select: { staff_id: true, employee_code: true, is_active: true },
        },
      },
    });

    if (!user) {
      throw Object.assign(new Error('Authenticated user record not found in organization'), {
        statusCode: 404,
      });
    }

    const roles = (user.user_roles_user_roles_user_idTousers || []).map(
      (ur) => ur.roles?.role_name || 'USER',
    );

    const parentRecord = user.parents_parents_user_idTousers;
    const studentRecords = user.students_students_user_idTousers || [];
    const staffRecord = user.staff_staff_user_idTousers;

    const linkedStudents = (parentRecord?.student_parents || []).map((sp) => ({
      studentId: sp.students.student_id,
      name: `${sp.students.first_name || ''} ${sp.students.last_name || ''}`.trim(),
      admissionNo: sp.students.admission_no || '',
      relationship: sp.relationship,
      isPrimaryContact: sp.is_primary_contact,
    }));

    const linkedParentsCount = studentRecords.reduce(
      (acc, st) => acc + (st.student_parents?.length || 0),
      0,
    );

    const isParent = Boolean(parentRecord) || roles.some((r) => r.toUpperCase().includes('PARENT'));
    const isStudent =
      studentRecords.length > 0 || roles.some((r) => r.toUpperCase().includes('STUDENT'));
    const isStaff =
      Boolean(staffRecord) ||
      roles.some((r) => ['TEACHER', 'FACULTY', 'STAFF'].includes(r.toUpperCase()));
    const isOrganizationAdmin = roles.some((r) =>
      ['ADMIN', 'SUPER_ADMIN', 'SYSTEM_ADMIN', 'PRINCIPAL'].includes(r.toUpperCase()),
    );

    const retentionObligations = [
      'Academic transcripts, assessment results, and progress cards are retained per institutional and statutory education record policies.',
      'Attendance registers and enrollment history are preserved for regulatory reporting and verification.',
      'Fee ledgers, payment transactions, receipts, and scholarship records are retained for financial audit and tax compliance.',
      'Admission dossiers and verified compliance documents are retained under applicable institutional retention schedules.',
    ];

    const safeguardNotices: string[] = [
      'Submitting a request does not immediately or destructively erase records; an authorized administrator reviews dependencies before account deactivation.',
      'Institution, campus, and organization accounts are never deleted through an individual user account deletion request.',
    ];

    if (linkedStudents.length > 0) {
      safeguardNotices.push(
        `This guardian account is linked to ${linkedStudents.length} student profile(s). Deleting/deactivating your login will not delete enrolled student academic or fee records.`,
      );
    }
    if (isStudent && linkedParentsCount > 0) {
      safeguardNotices.push(
        'This student account is linked to parent/guardian contacts. Unrelated parent accounts and statutory student records will not be cascade-deleted.',
      );
    }
    if (isOrganizationAdmin) {
      safeguardNotices.push(
        'Administrative role detected: another active administrator must remain assigned to the institution before your login access can be deactivated.',
      );
    }

    return {
      userId: user.user_id,
      organizationId: user.org_id,
      organizationName:
        user.organizations_users_org_idToorganizations?.org_name || 'EduLyfe Institution',
      fullName: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email,
      email: user.email,
      phone: user.phone,
      accountStatus: user.status,
      roles,
      isParent,
      isStudent,
      isStaff,
      isOrganizationAdmin,
      linkedStudents,
      linkedParentsCount,
      retentionObligations,
      safeguardNotices,
    };
  }

  private static toDto(
    ticket: any,
    requesterRoles: string[] = [],
    dependencies?: AccountDependenciesSummary,
  ): AccountDeletionRequestDto {
    const state = extractWorkflowState(ticket);
    const requester = ticket.users_helpdesk_tickets_org_id_requester_user_idTousers;
    const requesterName = requester
      ? `${requester.first_name || ''} ${requester.last_name || ''}`.trim() || requester.email
      : 'Unknown User';

    return {
      id: ticket.ticket_id,
      reference: toReference(ticket.ticket_id),
      userId: ticket.requester_user_id,
      organizationId: ticket.org_id,
      requesterName,
      requesterEmail: requester?.email || '',
      requesterPhone: requester?.phone || '',
      requesterRoles,
      reason: state.reason,
      status: state.status,
      requestedAt: new Date(ticket.created_at).toISOString(),
      reviewedAt: state.reviewedAt,
      reviewedBy: state.reviewedBy,
      reviewedByName: state.reviewedByName,
      completedAt: state.completedAt,
      cancelledAt: state.cancelledAt,
      rejectionReason: state.rejectionReason,
      adminNotes: state.adminNotes,
      dependencies,
      auditTrail: state.auditTrail,
    };
  }

  static async getMyDeletionOverview(orgId: string, userId: string) {
    const dependencies = await this.inspectAccountDependencies(orgId, userId);
    const category = await prisma.helpdesk_categories.findFirst({
      where: { org_id: orgId, category_name: ACCOUNT_DELETION_CATEGORY_NAME },
    });

    if (!category) {
      return { account: dependencies, requests: [] as AccountDeletionRequestDto[] };
    }

    const tickets = await prisma.helpdesk_tickets.findMany({
      where: {
        org_id: orgId,
        category_id: category.category_id,
        requester_user_id: userId,
      },
      include: {
        users_helpdesk_tickets_org_id_requester_user_idTousers: {
          select: { user_id: true, first_name: true, last_name: true, email: true, phone: true },
        },
        helpdesk_messages: true,
        helpdesk_ticket_history: {
          include: {
            users_helpdesk_ticket_history_org_id_action_byTousers: {
              select: { user_id: true, first_name: true, last_name: true, email: true },
            },
          },
          orderBy: { action_at: 'asc' },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    const requests = tickets.map((t) => this.toDto(t, dependencies.roles, dependencies));
    return { account: dependencies, requests };
  }

  static async createDeletionRequest(params: {
    orgId: string;
    userId: string;
    reason?: string;
    confirmDeletion: boolean;
    confirmationText?: string;
  }): Promise<{ request: AccountDeletionRequestDto; idempotentReused: boolean }> {
    const { orgId, userId, reason, confirmDeletion, confirmationText } = params;

    if (!confirmDeletion) {
      throw Object.assign(new Error('Explicit deletion confirmation is required.'), {
        statusCode: 400,
      });
    }

    const dependencies = await this.inspectAccountDependencies(orgId, userId);

    if (confirmationText && confirmationText.trim().toUpperCase() !== 'DELETE') {
      throw Object.assign(new Error('Confirmation text must match DELETE.'), {
        statusCode: 400,
      });
    }

    const category = await this.ensureCategory(orgId, userId);

    // Idempotency check: reuse existing active request if one already exists
    const existingTickets = await prisma.helpdesk_tickets.findMany({
      where: {
        org_id: orgId,
        category_id: category.category_id,
        requester_user_id: userId,
      },
      include: {
        users_helpdesk_tickets_org_id_requester_user_idTousers: {
          select: { user_id: true, first_name: true, last_name: true, email: true, phone: true },
        },
        helpdesk_messages: true,
        helpdesk_ticket_history: {
          include: {
            users_helpdesk_ticket_history_org_id_action_byTousers: {
              select: { user_id: true, first_name: true, last_name: true, email: true },
            },
          },
          orderBy: { action_at: 'asc' },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    for (const existing of existingTickets) {
      const state = extractWorkflowState(existing);
      if (['PENDING', 'UNDER_REVIEW', 'APPROVED'].includes(state.status)) {
        return {
          request: this.toDto(existing, dependencies.roles, dependencies),
          idempotentReused: true,
        };
      }
    }

    const cleanReason = reason?.trim() || 'User-initiated account deletion request';
    const ticketType = dependencies.isParent
      ? helpdesk_ticket_type.parent_submitted
      : helpdesk_ticket_type.internal;
    const linkedStudentId = dependencies.linkedStudents[0]?.studentId || null;

    const createdTicket = await prisma.$transaction(async (tx) => {
      const ticket = await tx.helpdesk_tickets.create({
        data: {
          org_id: orgId,
          ticket_type: ticketType,
          requester_user_id: userId,
          created_by: userId,
          student_id: linkedStudentId,
          category_id: category.category_id,
          priority: helpdesk_priority.high,
          status: concern_status.open,
        },
      });

      await tx.helpdesk_messages.create({
        data: {
          org_id: orgId,
          ticket_id: ticket.ticket_id,
          author_user_id: userId,
          message_type: helpdesk_message_type.initial_description,
          content: `Account Deletion Request (${toReference(ticket.ticket_id)})\nReason: ${cleanReason}`,
        },
      });

      await tx.helpdesk_ticket_history.create({
        data: {
          org_id: orgId,
          ticket_id: ticket.ticket_id,
          action_type: helpdesk_history_action.status_changed,
          actor_type: helpdesk_history_actor_type.user,
          old_value: {},
          new_value: {
            workflowStatus: 'PENDING',
            reason: cleanReason,
            note: 'Account deletion request submitted by account holder.',
            dependenciesSnapshot: {
              roles: dependencies.roles,
              linkedStudentsCount: dependencies.linkedStudents.length,
              isParent: dependencies.isParent,
              isStudent: dependencies.isStudent,
              isStaff: dependencies.isStaff,
            },
          },
          action_by: userId,
        },
      });

      return tx.helpdesk_tickets.findUniqueOrThrow({
        where: { ticket_id: ticket.ticket_id },
        include: {
          users_helpdesk_tickets_org_id_requester_user_idTousers: {
            select: { user_id: true, first_name: true, last_name: true, email: true, phone: true },
          },
          helpdesk_messages: true,
          helpdesk_ticket_history: {
            include: {
              users_helpdesk_ticket_history_org_id_action_byTousers: {
                select: { user_id: true, first_name: true, last_name: true, email: true },
              },
            },
            orderBy: { action_at: 'asc' },
          },
        },
      });
    });

    return {
      request: this.toDto(createdTicket, dependencies.roles, dependencies),
      idempotentReused: false,
    };
  }

  static async cancelMyDeletionRequest(params: {
    orgId: string;
    userId: string;
    ticketId: string;
    note?: string;
  }): Promise<AccountDeletionRequestDto> {
    const { orgId, userId, ticketId, note } = params;

    const category = await prisma.helpdesk_categories.findFirst({
      where: { org_id: orgId, category_name: ACCOUNT_DELETION_CATEGORY_NAME },
    });
    if (!category) {
      throw Object.assign(new Error('Deletion request not found'), { statusCode: 404 });
    }

    const ticket = await prisma.helpdesk_tickets.findFirst({
      where: {
        ticket_id: ticketId,
        org_id: orgId,
        category_id: category.category_id,
      },
      include: {
        helpdesk_ticket_history: { orderBy: { action_at: 'asc' } },
        helpdesk_messages: true,
      },
    });

    if (!ticket) {
      throw Object.assign(new Error('Deletion request not found'), { statusCode: 404 });
    }

    if (ticket.requester_user_id !== userId) {
      throw Object.assign(new Error('Forbidden: You can only cancel your own deletion request'), {
        statusCode: 403,
      });
    }

    const state = extractWorkflowState(ticket);
    if (!['PENDING', 'UNDER_REVIEW'].includes(state.status)) {
      throw Object.assign(new Error(`Cannot cancel request in status ${state.status}`), {
        statusCode: 400,
      });
    }

    const nowIso = new Date().toISOString();
    const updated = await prisma.$transaction(async (tx) => {
      await tx.helpdesk_tickets.update({
        where: { ticket_id: ticket.ticket_id },
        data: {
          status: concern_status.closed,
          closed_at: new Date(),
          updated_at: new Date(),
        },
      });

      await tx.helpdesk_ticket_history.create({
        data: {
          org_id: orgId,
          ticket_id: ticket.ticket_id,
          action_type: helpdesk_history_action.closed,
          actor_type: helpdesk_history_actor_type.user,
          old_value: { workflowStatus: state.status },
          new_value: {
            workflowStatus: 'CANCELLED',
            cancelledAt: nowIso,
            note: note?.trim() || 'Cancelled by account holder.',
          },
          action_by: userId,
        },
      });

      return tx.helpdesk_tickets.findUniqueOrThrow({
        where: { ticket_id: ticket.ticket_id },
        include: {
          users_helpdesk_tickets_org_id_requester_user_idTousers: {
            select: { user_id: true, first_name: true, last_name: true, email: true, phone: true },
          },
          helpdesk_messages: true,
          helpdesk_ticket_history: {
            include: {
              users_helpdesk_ticket_history_org_id_action_byTousers: {
                select: { user_id: true, first_name: true, last_name: true, email: true },
              },
            },
            orderBy: { action_at: 'asc' },
          },
        },
      });
    });

    const dependencies = await this.inspectAccountDependencies(orgId, userId);
    return this.toDto(updated, dependencies.roles, dependencies);
  }

  static async listAdminRequests(params: {
    orgId: string;
    status?: string;
    search?: string;
  }): Promise<AccountDeletionRequestDto[]> {
    const { orgId, status, search } = params;
    const category = await prisma.helpdesk_categories.findFirst({
      where: { org_id: orgId, category_name: ACCOUNT_DELETION_CATEGORY_NAME },
    });

    if (!category) return [];

    const tickets = await prisma.helpdesk_tickets.findMany({
      where: {
        org_id: orgId,
        category_id: category.category_id,
      },
      include: {
        users_helpdesk_tickets_org_id_requester_user_idTousers: {
          select: {
            user_id: true,
            first_name: true,
            last_name: true,
            email: true,
            phone: true,
            user_roles_user_roles_user_idTousers: {
              include: { roles: { select: { role_name: true } } },
            },
          },
        },
        helpdesk_messages: true,
        helpdesk_ticket_history: {
          include: {
            users_helpdesk_ticket_history_org_id_action_byTousers: {
              select: { user_id: true, first_name: true, last_name: true, email: true },
            },
          },
          orderBy: { action_at: 'asc' },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    const results: AccountDeletionRequestDto[] = [];
    const normalizedSearch = search?.trim().toLowerCase() || '';
    const normalizedStatus = status?.trim().toUpperCase() || '';

    for (const ticket of tickets) {
      const userObj = ticket.users_helpdesk_tickets_org_id_requester_user_idTousers;
      const roles = (userObj?.user_roles_user_roles_user_idTousers || []).map(
        (ur: any) => ur.roles?.role_name || 'USER',
      );
      const dependencies = await this.inspectAccountDependencies(
        orgId,
        ticket.requester_user_id,
      ).catch(() => undefined);
      const dto = this.toDto(ticket, roles, dependencies);

      if (normalizedStatus && normalizedStatus !== 'ALL' && dto.status !== normalizedStatus) {
        continue;
      }

      if (normalizedSearch) {
        const haystack = [
          dto.reference,
          dto.requesterName,
          dto.requesterEmail,
          dto.requesterPhone,
          dto.reason || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) {
          continue;
        }
      }

      results.push(dto);
    }

    return results;
  }

  static async reviewAdminRequest(params: {
    orgId: string;
    adminUserId: string;
    adminName: string;
    ticketId: string;
    decision: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';
    rejectionReason?: string;
    adminNotes?: string;
  }): Promise<AccountDeletionRequestDto> {
    const { orgId, adminUserId, adminName, ticketId, decision, rejectionReason, adminNotes } =
      params;

    if (decision === 'REJECTED' && !rejectionReason?.trim()) {
      throw Object.assign(new Error('A rejection reason is required when rejecting a request.'), {
        statusCode: 400,
      });
    }

    const category = await prisma.helpdesk_categories.findFirst({
      where: { org_id: orgId, category_name: ACCOUNT_DELETION_CATEGORY_NAME },
    });
    if (!category) {
      throw Object.assign(new Error('Deletion request not found'), { statusCode: 404 });
    }

    const ticket = await prisma.helpdesk_tickets.findFirst({
      where: {
        ticket_id: ticketId,
        org_id: orgId,
        category_id: category.category_id,
      },
      include: {
        helpdesk_ticket_history: { orderBy: { action_at: 'asc' } },
        helpdesk_messages: true,
      },
    });

    if (!ticket) {
      throw Object.assign(new Error('Deletion request not found'), { statusCode: 404 });
    }

    const currentState = extractWorkflowState(ticket);
    if (['COMPLETED', 'CANCELLED', 'REJECTED'].includes(currentState.status)) {
      throw Object.assign(
        new Error(`Request in status ${currentState.status} cannot be reviewed again.`),
        { statusCode: 400 },
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const nextConcernStatus = mapStatusToConcernStatus(decision);
    const historyAction = mapStatusToHistoryAction(decision);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.helpdesk_tickets.update({
        where: { ticket_id: ticket.ticket_id },
        data: {
          status: nextConcernStatus,
          resolved_at: decision === 'APPROVED' ? now : null,
          closed_at: decision === 'REJECTED' ? now : null,
          updated_at: now,
        },
      });

      await tx.helpdesk_ticket_history.create({
        data: {
          org_id: orgId,
          ticket_id: ticket.ticket_id,
          action_type: historyAction,
          actor_type: helpdesk_history_actor_type.user,
          old_value: { workflowStatus: currentState.status },
          new_value: {
            workflowStatus: decision,
            reviewedAt: nowIso,
            reviewedBy: adminUserId,
            reviewedByName: adminName,
            rejectionReason: decision === 'REJECTED' ? rejectionReason?.trim() : null,
            adminNotes: adminNotes?.trim() || null,
            note:
              decision === 'REJECTED'
                ? `Rejected: ${rejectionReason?.trim()}`
                : adminNotes?.trim() || `Marked as ${decision} by ${adminName}.`,
          },
          action_by: adminUserId,
        },
      });

      return tx.helpdesk_tickets.findUniqueOrThrow({
        where: { ticket_id: ticket.ticket_id },
        include: {
          users_helpdesk_tickets_org_id_requester_user_idTousers: {
            select: { user_id: true, first_name: true, last_name: true, email: true, phone: true },
          },
          helpdesk_messages: true,
          helpdesk_ticket_history: {
            include: {
              users_helpdesk_ticket_history_org_id_action_byTousers: {
                select: { user_id: true, first_name: true, last_name: true, email: true },
              },
            },
            orderBy: { action_at: 'asc' },
          },
        },
      });
    });

    const dependencies = await this.inspectAccountDependencies(
      orgId,
      ticket.requester_user_id,
    ).catch(() => undefined);
    return this.toDto(updated, dependencies?.roles || [], dependencies);
  }

  static async completeAdminRequest(params: {
    orgId: string;
    adminUserId: string;
    adminName: string;
    ticketId: string;
    adminNotes?: string;
  }): Promise<AccountDeletionRequestDto> {
    const { orgId, adminUserId, adminName, ticketId, adminNotes } = params;

    const category = await prisma.helpdesk_categories.findFirst({
      where: { org_id: orgId, category_name: ACCOUNT_DELETION_CATEGORY_NAME },
    });
    if (!category) {
      throw Object.assign(new Error('Deletion request not found'), { statusCode: 404 });
    }

    const ticket = await prisma.helpdesk_tickets.findFirst({
      where: {
        ticket_id: ticketId,
        org_id: orgId,
        category_id: category.category_id,
      },
      include: {
        helpdesk_ticket_history: { orderBy: { action_at: 'asc' } },
        helpdesk_messages: true,
      },
    });

    if (!ticket) {
      throw Object.assign(new Error('Deletion request not found'), { statusCode: 404 });
    }

    const currentState = extractWorkflowState(ticket);
    if (currentState.status !== 'APPROVED') {
      throw Object.assign(
        new Error('Only APPROVED deletion requests can be marked as COMPLETED.'),
        { statusCode: 400 },
      );
    }

    const dependencies = await this.inspectAccountDependencies(orgId, ticket.requester_user_id);
    if (dependencies.isOrganizationAdmin) {
      // Safeguard: never deactivate the last active admin of an organization
      const otherActiveAdmins = await prisma.user_roles.count({
        where: {
          user_id: { not: ticket.requester_user_id },
          users_user_roles_user_idTousers: {
            org_id: orgId,
            status: 'active',
          },
          roles: {
            role_name: { in: ['ADMIN', 'SUPER_ADMIN', 'SYSTEM_ADMIN', 'Admin', 'Super Admin'] },
          },
        },
      });
      if (otherActiveAdmins === 0) {
        throw Object.assign(
          new Error('Cannot deactivate the only active administrator for this organization.'),
          { statusCode: 409 },
        );
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();

    const updated = await prisma.$transaction(async (tx) => {
      // Deactivate login account only — preserve statutory academic, attendance, and financial records.
      await tx.users.update({
        where: { user_id: ticket.requester_user_id },
        data: {
          status: 'inactive',
          updated_by: adminUserId,
          updated_at: now,
        },
      });

      await tx.helpdesk_tickets.update({
        where: { ticket_id: ticket.ticket_id },
        data: {
          status: concern_status.resolved,
          resolved_at: now,
          updated_at: now,
        },
      });

      await tx.helpdesk_ticket_history.create({
        data: {
          org_id: orgId,
          ticket_id: ticket.ticket_id,
          action_type: helpdesk_history_action.resolved,
          actor_type: helpdesk_history_actor_type.user,
          old_value: { workflowStatus: currentState.status },
          new_value: {
            workflowStatus: 'COMPLETED',
            completedAt: nowIso,
            completedBy: adminUserId,
            adminNotes: adminNotes?.trim() || null,
            note:
              adminNotes?.trim() ||
              `Account login deactivated by ${adminName}; statutory academic and financial records preserved per retention policy.`,
          },
          action_by: adminUserId,
        },
      });

      return tx.helpdesk_tickets.findUniqueOrThrow({
        where: { ticket_id: ticket.ticket_id },
        include: {
          users_helpdesk_tickets_org_id_requester_user_idTousers: {
            select: { user_id: true, first_name: true, last_name: true, email: true, phone: true },
          },
          helpdesk_messages: true,
          helpdesk_ticket_history: {
            include: {
              users_helpdesk_ticket_history_org_id_action_byTousers: {
                select: { user_id: true, first_name: true, last_name: true, email: true },
              },
            },
            orderBy: { action_at: 'asc' },
          },
        },
      });
    });

    return this.toDto(updated, dependencies.roles, dependencies);
  }
}
