import { Router } from 'express';
import { checkPermission } from '../../../rbac/rbac.middleware';
import { PERMISSIONS } from '../../../rbac/permissions';
import { checkIdempotency } from '../../../middlewares/idempotency.middleware';
import { StudentController } from '../controllers/student.controller';
import { StudentEnrollmentController } from '../controllers/student-enrollment.controller';
import { StudentParentController } from '../controllers/student-parent.controller';
import { StudentAnalyticsController } from '../controllers/student-analytics.controller';
import { StudentAcademicsController } from '../controllers/student-academics.controller';
import { StudentDocumentController } from '../controllers/student-document.controller';
import { StudentPolicy } from '../policies/student.policy';
import { uploadSingleMiddleware } from '../../../middlewares/upload.middleware';

export const studentRouter = Router();

// Enrollment Desk & Approved Applications
studentRouter.get(
  '/approved-applications',
  checkPermission(StudentPolicy.canViewAll()),
  StudentController.getApprovedApplications,
);
studentRouter.post(
  '/convert-application/:applicationId',
  checkPermission(StudentPolicy.canCreate()),
  checkIdempotency,
  StudentController.convertApplication,
);

// Analytics & Dashboard
studentRouter.get(
  '/dashboard',
  checkPermission(StudentPolicy.canViewAll()),
  StudentAnalyticsController.getDashboard,
);
studentRouter.get('/search', checkPermission(StudentPolicy.canViewAll()), StudentController.search);

// Roll Number Audit & Safe Backfill Repair (before :id catch-all)
studentRouter.get(
  '/roll-numbers/missing',
  checkPermission(StudentPolicy.canViewAll()),
  StudentController.auditMissingRollNumbers,
);
studentRouter.post(
  '/roll-numbers/repair',
  checkPermission(StudentPolicy.canUpdate()),
  StudentController.repairMissingRollNumbers,
);

// Student Document Verification Queue & Document Type Configuration (before :id catch-all)
studentRouter.get(
  '/documents/queue',
  checkPermission(StudentPolicy.canViewAll()),
  StudentDocumentController.listQueue,
);
studentRouter.patch(
  '/documents/:documentId/verify',
  checkPermission(StudentPolicy.canUpdate()),
  StudentDocumentController.verifyDocument,
);
studentRouter.get(
  '/document-types',
  checkPermission(StudentPolicy.canViewAll()),
  StudentDocumentController.listDocumentTypes,
);
studentRouter.post(
  '/document-types',
  checkPermission(StudentPolicy.canUpdate()),
  StudentDocumentController.createDocumentType,
);
studentRouter.patch(
  '/document-types/:typeId',
  checkPermission(StudentPolicy.canUpdate()),
  StudentDocumentController.updateDocumentType,
);

// Student User Identity Linkage Audit & Safe Admin Linking (before :id catch-all)
studentRouter.get(
  '/identity-audit',
  checkPermission(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  StudentController.getIdentityLinkageAudit,
);
studentRouter.get(
  '/identity-audit/dry-run',
  checkPermission(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  StudentController.dryRunIdentityProvisioning,
);
studentRouter.post(
  '/:id/link-user',
  checkPermission(PERMISSIONS.ADMIN_DASHBOARD_VIEW),
  StudentController.linkVerifiedUser,
);

// Student Profile CRUD
studentRouter.post(
  '/',
  checkPermission(StudentPolicy.canCreate()),
  checkIdempotency,
  StudentController.create,
);
studentRouter.get('/', checkPermission(StudentPolicy.canViewAll()), StudentController.search);
studentRouter.get('/:id', checkPermission(StudentPolicy.canView()), StudentController.getById);
studentRouter.get(
  '/:id/profile',
  checkPermission(StudentPolicy.canView()),
  StudentController.getCompleteProfile,
);
studentRouter.get(
  '/:id/documents',
  checkPermission(StudentPolicy.canView()),
  StudentDocumentController.getStudentDocuments,
);
studentRouter.post(
  '/:id/documents',
  checkPermission(StudentPolicy.canUpdate()),
  uploadSingleMiddleware,
  StudentDocumentController.uploadStudentDocument,
);
studentRouter.get(
  '/:id/documents/:documentId/signed-url',
  checkPermission(StudentPolicy.canView()),
  StudentDocumentController.getSignedUrl,
);
studentRouter.post('/:id/avatar', uploadSingleMiddleware, StudentController.uploadAvatar);
studentRouter.delete('/:id/avatar', StudentController.deleteAvatar);
studentRouter.patch('/:id', checkPermission(StudentPolicy.canUpdate()), StudentController.update);
studentRouter.delete('/:id', checkPermission(StudentPolicy.canDelete()), StudentController.delete);
studentRouter.patch(
  '/:id/status',
  checkPermission(StudentPolicy.canUpdate()),
  checkIdempotency,
  StudentController.updateStatus,
);

// Timeline
studentRouter.get(
  '/:id/timeline',
  checkPermission(StudentPolicy.canView()),
  StudentAnalyticsController.getTimeline,
);

// Student Academics & Schedule Sub-Resources
studentRouter.get(
  '/:id/exams',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getExams,
);
studentRouter.get(
  '/:id/attendance/summary',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getAttendanceSummary,
);
studentRouter.get(
  '/:id/attendance/timeline',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getAttendanceTimeline,
);
studentRouter.get(
  '/:id/timetable/today',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getTodayTimetable,
);
studentRouter.get(
  '/:id/timetable/week',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getWeekTimetable,
);
studentRouter.get(
  '/:id/homework',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getHomework,
);
studentRouter.get(
  '/:id/results',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getResults,
);
studentRouter.get(
  '/:id/transport',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getTransport,
);
studentRouter.get(
  '/:id/library',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getLibrary,
);
studentRouter.get(
  '/:id/library/history',
  checkPermission(StudentPolicy.canView()),
  StudentAcademicsController.getLibraryHistory,
);

// Child Resources: Enrollments & Section Assignments
studentRouter.post(
  '/:id/enrollments',
  checkPermission(StudentPolicy.canManageEnrollment()),
  checkIdempotency,
  StudentEnrollmentController.enroll,
);
studentRouter.get(
  '/:id/enrollments',
  checkPermission(StudentPolicy.canView()),
  StudentEnrollmentController.getEnrollments,
);
studentRouter.patch(
  '/enrollments/:id/section',
  checkPermission(StudentPolicy.canManageEnrollment()),
  StudentEnrollmentController.assignSection,
);

// Child Resources: Parent Linkage
studentRouter.post(
  '/:id/parents',
  checkPermission(StudentPolicy.canManageParents()),
  checkIdempotency,
  StudentParentController.linkParent,
);
studentRouter.get(
  '/:id/parents',
  checkPermission(StudentPolicy.canView()),
  StudentParentController.getParents,
);
studentRouter.delete(
  '/:id/parents/:parentId',
  checkPermission(StudentPolicy.canManageParents()),
  StudentParentController.unlinkParent,
);
