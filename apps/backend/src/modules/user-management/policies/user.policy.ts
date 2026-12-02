import { PERMISSIONS } from '../../../rbac/permissions';

export class UserPolicy {
  static canView(): string {
    return PERMISSIONS.ADMIN_DASHBOARD_VIEW;
  }

  static canCreate(): string {
    return PERMISSIONS.ADMIN_DASHBOARD_VIEW;
  }

  static canUpdate(): string {
    return PERMISSIONS.ADMIN_DASHBOARD_VIEW;
  }

  static canManageRoles(): string {
    return PERMISSIONS.ADMIN_DASHBOARD_VIEW;
  }
}
