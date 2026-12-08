import { Router, Request, Response } from 'express';
import { checkPermission } from '../../rbac/rbac.middleware';
import { PERMISSIONS } from '../../rbac/permissions';
import prisma from '../../lib/prismaClient';
import { ParentOverviewService } from './services/parent-overview.service';

export const dashboardRouter = Router();

// ======================================
// CONSOLIDATED DASHBOARD SUMMARY (Role & Tenant Scoped)
// ======================================
dashboardRouter.get('/summary', async (req: Request, res: Response) => {
  const user = req.context?.user;
  const orgId =
    user?.org_id || user?.school_id || (req as any).user?.org_id || (req as any).user?.school_id;

  if (!orgId) {
    return res.status(403).json({
      error: 'UNAUTHORIZED_TENANT',
      message: 'User is not assigned to an organization',
    });
  }

  const roles = (user?.roles || []).map((r: string) => String(r).toUpperCase());
  const isStaffOrAdmin = roles.some((r: string) =>
    [
      'ADMIN',
      'ORG_ADMIN',
      'SUPERADMIN',
      'SUPER_ADMIN',
      'PRINCIPAL',
      'HOI',
      'FRONT_OFFICE',
      'ADMISSION_OFFICER',
      'COUNSELLOR',
      'FINANCE_OFFICER',
      'FINANCE_MANAGER',
      'ACCOUNTANT',
      'EXAM_CELL',
      'EXAM_CELL_ADMIN',
      'TEACHER',
      'FACULTY',
      'STAFF',
    ].includes(r),
  );

  if (!isStaffOrAdmin) {
    return res.json({
      kpis: {
        totalLeads: 0,
        activeApplications: 0,
        studentsEnrolled: 0,
        pendingAssessments: 0,
        feeCollectionTotal: 0,
        conversionRate: 0,
      },
      students: 0,
      totalApplications: 0,
      pendingAdmissions: 0,
      feeCollection: 0,
      funnel: [],
      recentActivities: [],
      pendingTasks: [],
    });
  }

  try {
    const [totalStudents, totalLeads, activeApplications, pendingAssessments] = await Promise.all([
      prisma.students.count({
        where: { org_id: orgId, status: 'active' },
      }),
      prisma.leads.count({
        where: { org_id: orgId },
      }),
      prisma.admissions_applications.count({
        where: {
          org_id: orgId,
          status: { in: ['submitted', 'under_review', 'approved'] },
        },
      }),
      prisma.admissions_applications.count({
        where: {
          org_id: orgId,
          status: { in: ['assessment_pending', 'documents_pending'] },
        },
      }),
    ]);

    const kpis = {
      totalLeads: totalLeads || 0,
      activeApplications: activeApplications || 0,
      studentsEnrolled: totalStudents || 0,
      pendingAssessments: pendingAssessments || 0,
      feeCollectionTotal: 0,
      conversionRate: totalLeads > 0 ? Math.round((activeApplications / totalLeads) * 100) : 0,
    };

    res.json({
      kpis,
      students: totalStudents || 0,
      totalApplications: activeApplications || 0,
      pendingAdmissions: activeApplications || 0,
      feeCollection: 0,
      funnel: [
        { stage: 'Inquiries', count: totalLeads },
        { stage: 'Applications', count: activeApplications },
        { stage: 'Assessments', count: pendingAssessments },
        { stage: 'Enrolled', count: totalStudents },
      ],
      recentActivities: [],
      pendingTasks: [],
    });
  } catch (err: any) {
    console.error('[DASHBOARD SUMMARY ERROR]', err);
    res.status(500).json({ error: err.message });
  }
});

// ======================================
// ADMIN OVERVIEW
// ======================================
dashboardRouter.get(
  '/admin/overview',
  checkPermission(PERMISSIONS.DASHBOARD_VIEW_ADMIN),
  async (req: Request, res: Response) => {
    // Strictly derive tenant identity from authenticated context (ignore client query/header overrides)
    const authenticatedUser = req.context?.user;
    const orgId = authenticatedUser?.org_id || authenticatedUser?.school_id;

    if (!orgId) {
      return res.status(403).json({
        error: 'UNAUTHORIZED_TENANT',
        message: 'User is not assigned to an organization',
      });
    }

    try {
      const results = await Promise.allSettled([
        prisma.students.count({
          where: { org_id: orgId, status: 'active' },
        }),
        prisma.sections.count({
          where: { academic_year_grades: { academic_years: { org_id: orgId } } },
        }),
        prisma.admissions_applications.count({
          where: {
            org_id: orgId,
            status: { in: ['submitted', 'under_review', 'documents_pending'] },
          },
        }),
        prisma.admissions_applications.count({
          where: { org_id: orgId },
        }),
        prisma.payment_transactions.aggregate({
          where: {
            payment_orders: {
              students: {
                org_id: orgId,
              },
            },
            status: 'success',
          },
          _sum: { amount: true },
        }),
      ]);

      const [studentsRes, sectionsRes, pendingAdmissionsRes, totalApplicationsRes, feeAggRes] =
        results;

      if (results.every((r) => r.status === 'rejected')) {
        const firstErr = (results[0] as PromiseRejectedResult).reason;
        throw firstErr;
      }

      const safeValue = <T>(result: PromiseSettledResult<T>, label: string, fallback: T): T => {
        if (result.status === 'fulfilled') return result.value;
        console.warn(`[DashboardRouter] Optional metric "${label}" failed on /admin/overview:`, {
          message: result.reason?.message || String(result.reason),
        });
        return fallback;
      };

      const studentsCount = safeValue(studentsRes, 'students', 0);
      const sectionsCount = safeValue(sectionsRes, 'sections', 0);
      const pendingAdmissionsCount = safeValue(pendingAdmissionsRes, 'pendingAdmissions', 0);
      const totalApplicationsCount = safeValue(totalApplicationsRes, 'totalApplications', 0);
      const feeAgg = safeValue(feeAggRes, 'feeCollection', { _sum: { amount: null } });

      const feeCollection = Number(feeAgg?._sum?.amount || 0);
      const attendanceRate = '0 Sessions Today';

      res.json({
        students: studentsCount || 0,
        classes: sectionsCount || 0,
        exams: 0,
        pendingAdmissions: pendingAdmissionsCount || 0,
        totalApplications: totalApplicationsCount || 0,
        feeCollection,
        attendanceRate,
      });
    } catch (err: any) {
      console.error('[DASHBOARD ERROR]', err);
      res.status(500).json({ error: err?.message || 'Failed to load admin dashboard overview' });
    }
  },
);

// ======================================
// FACULTY OVERVIEW
// ======================================
dashboardRouter.get(
  '/faculty/overview',
  checkPermission(PERMISSIONS.DASHBOARD_VIEW_FACULTY),
  async (req: Request, res: Response) => {
    const userId = req.context?.user?.id || (req as any).user?.id;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: Missing user context' });
    }

    try {
      // Sections Handled: Union of class-teacher sections and active subject-teacher sections
      const [classTeacherSections, subjectAssignments] = await Promise.all([
        prisma.sections.findMany({
          where: {
            staff: {
              user_id: userId,
              is_active: true,
            },
            is_active: true,
          },
          select: { section_id: true },
        }),
        prisma.section_subject_faculty_assignments.findMany({
          where: {
            staff: {
              user_id: userId,
              is_active: true,
            },
            is_active: true,
            sections: { is_active: true },
          },
          select: { section_id: true },
        }),
      ]);

      const distinctSectionIds = new Set<string>([
        ...classTeacherSections.map((s) => s.section_id),
        ...subjectAssignments.map((a) => a.section_id),
      ]);

      res.json({
        sections_count: distinctSectionIds.size,
        classes_today: 0,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  },
);

// ======================================
// LIVE TIMELINE (Personalized)
// ======================================
dashboardRouter.get('/timeline', async (req: Request, res: Response) => {
  const user = req.context?.user || (req as any).user;
  const orgId = user?.org_id || user?.school_id;

  if (!orgId) {
    return res.status(403).json({
      error: 'UNAUTHORIZED_TENANT',
      message: 'User is not assigned to an organization',
    });
  }

  const roles = (user?.roles || []).map((r: string) => String(r).toUpperCase());
  const isStaffOrAdmin = roles.some((r: string) =>
    [
      'ADMIN',
      'ORG_ADMIN',
      'SUPERADMIN',
      'SUPER_ADMIN',
      'PRINCIPAL',
      'HOI',
      'FRONT_OFFICE',
      'ADMISSION_OFFICER',
      'COUNSELLOR',
      'FINANCE_OFFICER',
      'FINANCE_MANAGER',
      'ACCOUNTANT',
      'EXAM_CELL',
      'EXAM_CELL_ADMIN',
      'TEACHER',
      'FACULTY',
      'STAFF',
    ].includes(r),
  );

  if (!isStaffOrAdmin) {
    return res.json({ success: true, data: [] });
  }

  try {
    const [applications, payments] = await Promise.all([
      prisma.admissions_applications.findMany({
        where: { org_id: orgId },
        orderBy: { created_at: 'desc' },
        take: 10,
        select: {
          application_id: true,
          application_number: true,
          status: true,
          created_at: true,
        },
      }),
      prisma.payment_transactions.findMany({
        where: {
          payment_orders: {
            students: {
              org_id: orgId,
            },
          },
        },
        orderBy: { created_at: 'desc' },
        take: 10,
        select: {
          payment_transaction_id: true,
          amount: true,
          payment_method: true,
          status: true,
          created_at: true,
        },
      }),
    ]);

    const admissionEvents = applications.map((app) => ({
      id: app.application_id,
      type: 'ADMISSION',
      title: `Application ${app.application_number}`,
      description: `Application status: ${app.status}`,
      time: app.created_at,
      icon: 'FileText',
      color: 'amber',
    }));

    const paymentEvents = payments.map((p) => ({
      id: p.payment_transaction_id,
      type: 'PAYMENT',
      title: `Fee Payment: Rs. ${Number(p.amount)}`,
      description: `Method: ${p.payment_method} - Status: ${p.status}`,
      time: p.created_at,
      icon: 'CreditCard',
      color: 'emerald',
    }));

    const events = [...admissionEvents, ...paymentEvents]
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 15);

    res.json(events);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ======================================
// PARENT OVERVIEW
// ======================================
dashboardRouter.get(
  '/parent/overview',
  checkPermission(PERMISSIONS.DASHBOARD_VIEW_PARENT),
  async (req: Request, res: Response) => {
    try {
      const user = req.context?.user;
      if (!user) {
        return res.status(401).json({ error: 'Unauthorized: No session context' });
      }

      const orgId = user.org_id || user.school_id;
      if (!orgId) {
        return res.status(403).json({
          error: 'UNAUTHORIZED_TENANT',
          message: 'User is not assigned to an organization',
        });
      }

      const overview = await ParentOverviewService.getParentOverview(orgId, user.id, user.email);

      return res.json(overview);
    } catch (err: any) {
      console.error('[DashboardRouter] Error fetching parent overview:', err);
      return res.status(500).json({ error: err.message || 'Internal server error' });
    }
  },
);
