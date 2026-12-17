import assert from 'node:assert/strict';
import prisma from '../../../lib/prismaClient';
import { AccountDeletionService } from '../services/account-deletion.service';

async function runTests() {
  const orgId = '11111111-1111-1111-1111-111111111111';
  const userId = '22222222-2222-2222-2222-222222222222';
  const otherUserId = '33333333-3333-3333-3333-333333333333';
  const categoryId = '44444444-4444-4444-4444-444444444444';
  const ticketId = '55555555-5555-5555-5555-555555555555';

  // Stub Prisma methods in-memory (no DB mutations)
  (prisma.users as any).findFirst = async () => ({
    user_id: userId,
    org_id: orgId,
    first_name: 'Asha',
    last_name: 'Rao',
    email: 'asha.rao@example.com',
    phone: '+919876543210',
    status: 'active',
    organizations_users_org_idToorganizations: {
      org_id: orgId,
      org_name: 'EduLyfe Demo School',
    },
    user_roles_user_roles_user_idTousers: [{ roles: { role_name: 'PARENT' } }],
    parents_parents_user_idTousers: {
      parent_id: 'parent-1',
      student_parents: [
        {
          relationship: 'mother',
          is_primary_contact: true,
          students: {
            student_id: 'student-1',
            admission_no: 'ADM-2026-001',
            first_name: 'Rohan',
            last_name: 'Rao',
          },
        },
      ],
    },
    students_students_user_idTousers: [],
    staff_staff_user_idTousers: null,
  });

  (prisma.helpdesk_categories as any).findFirst = async () => ({
    category_id: categoryId,
    org_id: orgId,
    category_name: 'Account Deletion Request',
  });

  // 1. Linked parent/student dependency inspection
  const summary = await AccountDeletionService.inspectAccountDependencies(orgId, userId);
  assert.equal(summary.isParent, true);
  assert.equal(summary.linkedStudents.length, 1);
  assert.equal(summary.linkedStudents[0].admissionNo, 'ADM-2026-001');
  assert.ok(summary.retentionObligations.length > 0);
  assert.ok(summary.safeguardNotices.some((n) => n.includes('1 student profile')));

  // 2. Explicit confirmation required
  await assert.rejects(
    () =>
      AccountDeletionService.createDeletionRequest({
        orgId,
        userId,
        confirmDeletion: false,
      }),
    /Explicit deletion confirmation is required/,
  );

  // 3. Idempotency: reuse active request
  (prisma.helpdesk_tickets as any).findMany = async () => [
    {
      ticket_id: ticketId,
      org_id: orgId,
      requester_user_id: userId,
      created_at: new Date('2026-12-15T10:00:00Z'),
      users_helpdesk_tickets_org_id_requester_user_idTousers: {
        user_id: userId,
        first_name: 'Asha',
        last_name: 'Rao',
        email: 'asha.rao@example.com',
        phone: '+919876543210',
      },
      helpdesk_messages: [],
      helpdesk_ticket_history: [
        {
          ticket_history_id: 'hist-1',
          action_type: 'status_changed',
          action_by: userId,
          action_at: new Date('2026-12-15T10:00:00Z'),
          new_value: { workflowStatus: 'PENDING', reason: 'No longer enrolled' },
        },
      ],
    },
  ];

  const reused = await AccountDeletionService.createDeletionRequest({
    orgId,
    userId,
    reason: 'Duplicate click',
    confirmDeletion: true,
    confirmationText: 'DELETE',
  });
  assert.equal(reused.idempotentReused, true);
  assert.equal(reused.request.id, ticketId);

  // 4. Ownership safeguard on cancel
  (prisma.helpdesk_tickets as any).findFirst = async () => ({
    ticket_id: ticketId,
    org_id: orgId,
    requester_user_id: otherUserId,
    helpdesk_ticket_history: [],
    helpdesk_messages: [],
  });
  await assert.rejects(
    () =>
      AccountDeletionService.cancelMyDeletionRequest({
        orgId,
        userId,
        ticketId,
      }),
    /Forbidden/,
  );

  // 5. Rejection reason required
  await assert.rejects(
    () =>
      AccountDeletionService.reviewAdminRequest({
        orgId,
        adminUserId: otherUserId,
        adminName: 'Admin User',
        ticketId,
        decision: 'REJECTED',
      }),
    /rejection reason is required/i,
  );

  // 6. Completion requires APPROVED state
  (prisma.helpdesk_tickets as any).findFirst = async () => ({
    ticket_id: ticketId,
    org_id: orgId,
    requester_user_id: userId,
    helpdesk_messages: [],
    helpdesk_ticket_history: [
      {
        ticket_history_id: 'hist-1',
        action_type: 'status_changed',
        action_by: userId,
        action_at: new Date('2026-12-15T10:00:00Z'),
        new_value: { workflowStatus: 'PENDING' },
      },
    ],
  });
  await assert.rejects(
    () =>
      AccountDeletionService.completeAdminRequest({
        orgId,
        adminUserId: otherUserId,
        adminName: 'Admin User',
        ticketId,
      }),
    /Only APPROVED deletion requests can be marked as COMPLETED/,
  );

  console.log('All AccountDeletionService unit tests passed (6/6).');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
