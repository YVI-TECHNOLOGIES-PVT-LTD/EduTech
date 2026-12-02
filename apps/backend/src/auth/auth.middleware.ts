import { Request, Response, NextFunction } from 'express';
import { sessionService } from './session.service';
import { normalizeRoles } from '../rbac/role-normalization';

declare global {
  namespace Express {
    interface Request {
      context?: {
        user: {
          id: string;
          email: string;
          full_name?: string;
          phone?: string;
          phone_number?: string;
          org_id: string;
          school_id: string;
          org_name?: string;
          tenant_name?: string;
          roles: string[];
          permissions: string[];
          login_status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED';
          hasEnrolledStudent?: boolean;
          isPostAdmission?: boolean;
          staff_id?: string;
          student_id?: string;
          parent_id?: string;
          parent_student_ids?: string[];
        };
        token: string;
      };
    }
  }
}

export const authenticate = async (req: Request, res: Response, next: NextFunction) => {
  // Public route bypass safeguard: Never reject unauthenticated public auth/public endpoints
  const reqUrl = req.originalUrl || req.url || '';
  const isPublicRoute =
    reqUrl.includes('/auth/login') ||
    reqUrl.includes('/auth/refresh') ||
    reqUrl.includes('/admission/register') ||
    reqUrl.includes('/admission/verify-otp') ||
    reqUrl.includes('/admission/public-apply') ||
    reqUrl.includes('/public/') ||
    reqUrl.includes('/fees/payments/webhook') ||
    reqUrl.includes('/razorpay/webhook') ||
    reqUrl.includes('/health');

  if (isPublicRoute) {
    return next();
  }

  const authHeader = req.headers.authorization;
  console.log(
    `[AuthMiddleware] Header present: ${!!authHeader}, StartsWithBearer: ${authHeader?.startsWith('Bearer ')}`,
  );

  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const userProfile = await sessionService.validateSession(token);

    if (!userProfile) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }

    req.context = {
      user: {
        id: userProfile.id,
        email: userProfile.email,
        full_name: userProfile.full_name,
        phone: userProfile.phone,
        phone_number: userProfile.phone,
        org_id: userProfile.org_id || userProfile.school_id,
        school_id: userProfile.school_id || userProfile.org_id,
        org_name: userProfile.org_name,
        tenant_name: userProfile.tenant_name,
        roles: userProfile.roles,
        permissions: userProfile.permissions,
        login_status: userProfile.login_status,
        hasEnrolledStudent: userProfile.hasEnrolledStudent,
        isPostAdmission: userProfile.isPostAdmission,
        staff_id: userProfile.staff_id,
        student_id: userProfile.student_id,
        parent_id: userProfile.parent_id,
        parent_student_ids: userProfile.parent_student_ids,
      },
      token,
    };

    next();
  } catch (error) {
    console.error('Authentication Error:', error);
    return res.status(401).json({ error: 'Authentication failed' });
  }
};
export const authenticateOptional = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.split(' ')[1];

  try {
    const userProfile = await sessionService.validateSession(token);

    if (userProfile) {
      req.context = {
        user: {
          id: userProfile.id,
          email: userProfile.email,
          full_name: userProfile.full_name,
          phone: userProfile.phone,
          phone_number: userProfile.phone,
          org_id: userProfile.org_id || userProfile.school_id,
          school_id: userProfile.school_id || userProfile.org_id,
          org_name: userProfile.org_name,
          tenant_name: userProfile.tenant_name,
          roles: userProfile.roles,
          permissions: userProfile.permissions,
          login_status: userProfile.login_status,
          hasEnrolledStudent: userProfile.hasEnrolledStudent,
          isPostAdmission: userProfile.isPostAdmission,
          staff_id: userProfile.staff_id,
          student_id: userProfile.student_id,
          parent_id: userProfile.parent_id,
          parent_student_ids: userProfile.parent_student_ids,
        },
        token,
      };
    }
    next();
  } catch (error) {
    // Silently continue for optional auth
    next();
  }
};

export const checkLoginApproval = (req: Request, res: Response, next: NextFunction) => {
  const user = req.context?.user;
  if (!user) return next();

  // Admins, Faculty, and Staff (including Finance) are approved bypass
  const canonicalRoles = normalizeRoles(user.roles);
  if (
    canonicalRoles.some((r) =>
      [
        'SUPERADMIN',
        'SUPER_ADMIN',
        'ADMIN',
        'ORG_ADMIN',
        'HOI',
        'HEAD_OF_INSTITUTE',
        'PRINCIPAL',
        'FACULTY',
        'TEACHER',
        'FINANCE_MANAGER',
        'FINANCE_OFFICER',
        'ACCOUNTANT',
        'STAFF',
      ].includes(r),
    ) ||
    Boolean(user.staff_id)
  ) {
    return next();
  }

  if (user.login_status !== 'APPROVED') {
    const allowedPaths = [
      '/me',
      '/admissions/my',
      '/v1/admission/my',
      '/v1/admission/application/my',
      '/v1/admission/application',
      '/v1/admission/public-apply',
      '/v1/admission/apply',
      '/v1/admission/crm/enquiries',
      '/v1/admission/enquiries',
      '/v1/admission/assessment',
    ];
    const isAllowed = allowedPaths.some(
      (path) => req.path === path || req.path.startsWith(path + '/'),
    );

    // Legacy and CRM application detail views for pending-login parents
    if (req.path.match(/^\/admissions\/[0-9a-f-]{36}$/)) {
      return next();
    }
    if (req.path.match(/^\/v1\/admission\/application\/[0-9a-f-]{36}(\/|$)/)) {
      return next();
    }

    if (!isAllowed) {
      return res.status(403).json({
        error: 'Account login pending approval',
        login_status: user.login_status,
      });
    }
  }

  next();
};
