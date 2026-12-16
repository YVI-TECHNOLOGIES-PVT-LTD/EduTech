import { Router } from 'express';
import { checkPermission } from '../../../rbac/rbac.middleware';
import { UserPolicy } from '../policies/user.policy';
import { AccountDeletionController } from '../controllers/account-deletion.controller';

export const accountDeletionRouter = Router();

// Self-service authenticated user routes (strictly scoped to req.context.user)
accountDeletionRouter.get('/me', AccountDeletionController.getMyOverview);
accountDeletionRouter.post('/requests', AccountDeletionController.createRequest);
accountDeletionRouter.post('/requests/:id/cancel', AccountDeletionController.cancelMyRequest);

// Admin review & lifecycle management routes (strictly RBAC + org_id isolated)
accountDeletionRouter.get(
  '/admin/requests',
  checkPermission(UserPolicy.canView()),
  AccountDeletionController.listAdminRequests,
);
accountDeletionRouter.patch(
  '/admin/requests/:id/review',
  checkPermission(UserPolicy.canUpdate()),
  AccountDeletionController.reviewAdminRequest,
);
accountDeletionRouter.post(
  '/admin/requests/:id/complete',
  checkPermission(UserPolicy.canUpdate()),
  AccountDeletionController.completeAdminRequest,
);
