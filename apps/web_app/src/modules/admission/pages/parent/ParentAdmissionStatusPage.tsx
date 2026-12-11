import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  Clock,
  Calendar,
  GraduationCap,
  ArrowRight,
  FileText,
  Award,
  AlertCircle,
  CreditCard,
  UserCheck,
  Users,
  RefreshCw,
  Plus,
} from 'lucide-react';
import { useActiveAdmissionApplication } from '../../hooks/useActiveAdmissionApplication';
import { ActiveApplicationBanner } from '../../components/ActiveApplicationBanner';
import { formatStatusLabel, getStatusColor } from '../../core/AdmissionStatusMapper';
import {
  useGetDecisionQuery,
  useGetApplicationFeeQuery,
  useGetApplicationAssessmentQuery,
  useGetApplicationDocumentsQuery,
} from '@/shared/api/admission.api';
import {
  PageContainer,
  PageHeader,
  SectionHeader,
  EmptyState,
} from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { toast } from 'sonner';
import { admissionApi } from '../../admission.api';
import { ParentOnboardingFormCard } from '../../components/ParentOnboardingFormCard';
import { RazorpayCheckout } from '@/components/RazorpayCheckout';
import { useDispatch } from 'react-redux';
import { apiSlice } from '@/app/store/apiSlice';

export function ParentAdmissionStatusPage() {
  const navigate = useNavigate();
  const {
    activeApplication,
    activeApplicationId,
    applications,
    setActiveApplicationId,
    hasMultiple,
    studentName,
    appNumber,
    gradeApplied,
    isLoading: isAppLoading,
    error: appError,
    refetch: refetchApps,
  } = useActiveAdmissionApplication();

  const {
    data: decisionData,
    isLoading: isDecisionLoading,
    isFetching: isDecisionFetching,
    refetch: refetchDecision,
  } = useGetDecisionQuery(activeApplicationId, {
    skip: !activeApplicationId,
  });

  const {
    data: feeData,
    isLoading: isFeeLoading,
    isFetching: isFeeFetching,
    refetch: refetchFee,
  } = useGetApplicationFeeQuery(activeApplicationId, {
    skip: !activeApplicationId,
  });

  const {
    data: assessmentData,
    isLoading: isAssessmentLoading,
    isFetching: isAssessmentFetching,
    refetch: refetchAssessment,
  } = useGetApplicationAssessmentQuery(activeApplicationId, {
    skip: !activeApplicationId,
  });

  const {
    data: uploadedDocs = [],
    isLoading: isDocsLoading,
    isFetching: isDocsFetching,
    refetch: refetchDocs,
  } = useGetApplicationDocumentsQuery(activeApplicationId, {
    skip: !activeApplicationId,
  });

  const [isAcceptingOffer, setIsAcceptingOffer] = React.useState(false);
  const [workflowState, setWorkflowState] = React.useState<any>(null);
  const [isSimulatingPayment, setIsSimulatingPayment] = React.useState(false);
  const [mockPaymentMethod, setMockPaymentMethod] = React.useState('mock_upi');
  const dispatch = useDispatch();

  const loadWorkflow = React.useCallback(async () => {
    if (!activeApplicationId) return;
    try {
      const res: any = await admissionApi.getOnboardingWorkflow(activeApplicationId);
      setWorkflowState(res?.data || res);
    } catch {
      // Non-fatal fallback
    }
  }, [activeApplicationId]);

  React.useEffect(() => {
    loadWorkflow();
  }, [loadWorkflow]);

  const handleAcceptOffer = async () => {
    if (!activeApplicationId) return;
    setIsAcceptingOffer(true);
    try {
      await admissionApi.respondToOffer(activeApplicationId, {
        response: 'accepted',
        remarks: 'Accepted via Parent Portal',
      });
      dispatch(apiSlice.util.invalidateTags(['ParentPortal', 'Application']));
      toast.success(
        'Admission offer accepted! Please complete the DEMO / MOCK First-Quarter Payment below to unlock student registration.',
      );
      await Promise.all([refetchApps(), refetchDecision(), refetchFee(), loadWorkflow()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to accept admission offer');
    } finally {
      setIsAcceptingOffer(false);
    }
  };

  const handleDeclineOffer = async () => {
    if (!activeApplicationId) return;
    setIsAcceptingOffer(true);
    try {
      await admissionApi.respondToOffer(activeApplicationId, {
        response: 'declined',
        remarks: 'Declined via Parent Portal',
      });
      toast.info('Admission offer declined.');
      await Promise.all([refetchApps(), refetchDecision(), loadWorkflow()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to decline offer');
    } finally {
      setIsAcceptingOffer(false);
    }
  };

  const handleSimulateMockPayment = async (outcome: 'successful' | 'failed' | 'cancelled') => {
    if (!activeApplicationId) return;
    setIsSimulatingPayment(true);
    try {
      const res: any = await admissionApi.simulateMockPayment(activeApplicationId, {
        outcome,
        mock_payment_reference: workflowState?.mock_payment?.mock_payment_reference,
        payment_method: mockPaymentMethod,
      });
      const data = res?.data || res;
      if (data?.verified) {
        dispatch(
          apiSlice.util.invalidateTags([
            'ParentPortal',
            'Application',
            'Student',
            'Parent',
            'Enrollment',
          ]),
        );
        toast.success(
          data?.student?.admission_no
            ? `Payment verified! Student registered (${data.student.admission_no}) & Parent Onboarding Activated.`
            : 'DEMO / MOCK PAYMENT verified by backend! Student registration is now unlocked.',
        );
      } else if (outcome === 'failed') {
        toast.error('Simulated Mock Payment failed. Student remains unregistered. You may retry.');
      } else {
        toast.warning('Mock payment cancelled. Student remains unregistered.');
      }
      await Promise.all([refetchApps(), loadWorkflow()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Mock payment simulation failed');
    } finally {
      setIsSimulatingPayment(false);
    }
  };

  if (isAppLoading) {
    return (
      <PageContainer variant="default">
        <div className="p-12 text-center space-y-3">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-muted-foreground">Loading evaluation status...</p>
        </div>
      </PageContainer>
    );
  }

  if (appError) {
    return (
      <PageContainer variant="default">
        <div className="p-12 text-center space-y-4 max-w-md mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground">Failed to load status</h3>
            <p className="text-xs text-muted-foreground mt-1">
              Unable to retrieve admission status. Please try again.
            </p>
          </div>
          <Button
            onClick={() => refetchApps()}
            variant="outline"
            size="sm"
            className="font-bold text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      </PageContainer>
    );
  }

  if (!activeApplication) {
    return (
      <PageContainer variant="default">
        <PageHeader
          title="Application Evaluation & Decision Status"
          description="Real-time pipeline tracking, document verification milestones, and decision alerts."
          badge={
            <Badge
              variant="outline"
              className="text-[10px] font-black uppercase tracking-wider text-indigo-600 border-indigo-200"
            >
              Admission Self-Service
            </Badge>
          }
        />
        <EmptyState
          title="No Admission Applications Found"
          description="You need an active admission application to track evaluation and decision progress."
          action={
            <Button
              onClick={() => navigate('/app/admissions/wizard')}
              className="font-bold text-xs px-6 shadow-md"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Start New Application
            </Button>
          }
        />
      </PageContainer>
    );
  }

  // Strict identity guarded decision resolution
  const isMatchingDecision = Boolean(
    !isDecisionFetching &&
    decisionData &&
    (!('application_id' in decisionData) ||
      (decisionData as any).application_id === activeApplicationId),
  );
  const currentDecision = isMatchingDecision
    ? decisionData
    : activeApplication.admission_decisions || null;

  // Strict identity guarded fee resolution
  const isMatchingFee = Boolean(
    !isFeeFetching && feeData && feeData.application_id === activeApplicationId,
  );
  const currentFee = isMatchingFee
    ? feeData
    : activeApplication.admission_fee_payments || (activeApplication as any).payment || null;

  // Strict identity guarded assessment resolution
  const isMatchingAssessment = Boolean(
    !isAssessmentFetching &&
    assessmentData &&
    (!('application_id' in assessmentData) ||
      (assessmentData as any).application_id === activeApplicationId),
  );
  const currentAssessment = isMatchingAssessment
    ? assessmentData
    : activeApplication.application_assessments || null;

  const rawStatus = (activeApplication.status || 'submitted').toLowerCase();
  const decisionStatus = (
    currentDecision?.decision_status ||
    activeApplication.admission_decisions?.decision_status ||
    ''
  ).toLowerCase();

  const isApproved =
    decisionStatus === 'approved' || rawStatus === 'approved' || rawStatus === 'enrolled';
  const isWaitlisted = decisionStatus === 'waitlisted' || rawStatus === 'waitlisted';
  const isRejected = decisionStatus === 'rejected' || rawStatus === 'rejected';
  const hasConfirmedStudentRecord = Boolean(
    (activeApplication as any)?.students?.admission_no &&
    !String((activeApplication as any).students.admission_no).startsWith('PROV-'),
  );
  const isEnrolled = workflowState
    ? Boolean(workflowState.student_enrolled)
    : rawStatus === 'enrolled' ||
      Boolean((activeApplication as any)?.is_enrolled) ||
      hasConfirmedStudentRecord;

  const isFeePaid =
    currentFee?.payment_status === 'paid' ||
    currentFee?.payment_status === 'waived' ||
    activeApplication.is_fee_paid ||
    activeApplication.payment_status === 'paid' ||
    activeApplication.payment?.payment_status === 'paid' ||
    isEnrolled;

  // Strict identity guarded document list resolution
  const isMatchingDocs = Boolean(
    !isDocsFetching &&
    uploadedDocs &&
    Array.isArray(uploadedDocs) &&
    (uploadedDocs.length === 0 ||
      uploadedDocs.every(
        (d: any) => !d.application_id || d.application_id === activeApplicationId,
      )),
  );

  const allDocs =
    isMatchingDocs && uploadedDocs.length > 0
      ? uploadedDocs
      : activeApplication.documents || (activeApplication as any).admission_documents || [];

  const hasDocCorrection = allDocs.some(
    (d: any) => d.verify_status === 'rejected' || d.verify_status === 'resubmission_requested',
  );
  const allDocsVerified =
    allDocs.length > 0 && allDocs.every((d: any) => d.verify_status === 'verified');
  const hasDocsUploaded = allDocs.length > 0;

  // Assessment stage calculation
  const hasAssessmentScore =
    currentAssessment?.marks_obtained !== null && currentAssessment?.marks_obtained !== undefined;
  const assessmentPassed =
    currentAssessment?.result === 'pass' ||
    currentAssessment?.result === 'recommended' ||
    (currentAssessment?.percentage ?? 0) >= 40;

  const submittedDate =
    activeApplication.application_date ||
    activeApplication.submitted_at ||
    activeApplication.created_at;
  const formattedSubmittedDate = submittedDate
    ? new Date(submittedDate).toLocaleDateString()
    : 'Recently';

  const refetchAll = () => {
    refetchApps();
    refetchDecision();
    refetchFee();
    refetchAssessment();
    refetchDocs();
  };

  return (
    <PageContainer variant="default">
      {/* Canonical Page Header */}
      <PageHeader
        title="Application Evaluation & Decision Status"
        description="Real-time pipeline tracking, document verification milestones, and decision alerts."
        badge={
          <Badge
            variant="outline"
            className="text-[10px] font-black uppercase tracking-wider text-indigo-600 border-indigo-200"
          >
            Admission Self-Service
          </Badge>
        }
        actions={
          <div className="flex items-center space-x-2 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 rounded-xl border border-indigo-100 dark:border-indigo-800">
            <span className="text-[10px] font-bold text-muted-foreground">ACTIVE APP:</span>
            <span className="text-xs font-bold font-mono text-indigo-600 dark:text-indigo-400">
              {appNumber}
            </span>
          </div>
        }
      />

      {/* Canonical Active Application Overview Banner with Child Switcher */}
      <ActiveApplicationBanner
        activeApplication={activeApplication}
        applications={applications}
        activeApplicationId={activeApplicationId}
        setActiveApplicationId={setActiveApplicationId}
        hasMultiple={hasMultiple}
        studentName={studentName}
        appNumber={appNumber}
        gradeApplied={gradeApplied}
      />

      {/* Application Details Summary Card */}
      <Card className="p-6 sm:p-8 rounded-2xl border-border/80 bg-card shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              APPLICATION REF: <span className="font-mono">{appNumber}</span>
            </span>
            <h3 className="text-lg font-bold text-foreground mt-0.5">{studentName}</h3>
            <p className="text-xs text-muted-foreground font-medium mt-0.5">
              Grade Applied: {gradeApplied} • Submitted on {formattedSubmittedDate}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={refetchAll}
              className="text-xs text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh</span>
            </button>
            <span
              className={`px-3.5 py-1 rounded-full border text-[10px] font-extrabold uppercase tracking-wider ${getStatusColor(
                rawStatus,
              )}`}
            >
              {formatStatusLabel(rawStatus)}
            </span>
          </div>
        </div>

        {/* Enrolled Student SIS Card (if enrolled) */}
        {isEnrolled && (
          <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-50 via-card to-indigo-50/50 dark:from-emerald-950/30 dark:to-indigo-950/30 border border-emerald-200 dark:border-emerald-800 space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center font-bold">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  Official Student Enrollment Cleared
                </h4>
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  Welcome to EduTrack ERP! Student records and academic seat provisioning are
                  active.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
              <div className="p-2.5 bg-background rounded-xl border border-border">
                <span className="text-[10px] font-bold text-muted-foreground uppercase">
                  Student Name
                </span>
                <p className="font-bold text-foreground text-sm mt-0.5">{studentName}</p>
              </div>
              <div className="p-2.5 bg-background rounded-xl border border-border">
                <span className="text-[10px] font-bold text-muted-foreground uppercase">
                  Class / Grade
                </span>
                <p className="font-bold text-foreground text-sm mt-0.5">{gradeApplied}</p>
              </div>
              <div className="p-2.5 bg-background rounded-xl border border-border">
                <span className="text-[10px] font-bold text-muted-foreground uppercase">
                  Enrollment Status
                </span>
                <p className="font-bold text-emerald-600 dark:text-emerald-400 text-sm mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Enrolled
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Dynamic Admission Milestones Timeline */}
        <div className="space-y-4 pt-2">
          <SectionHeader
            title="Admission Workflow Milestones"
            description="Chronological progress through the Stage-1 evaluation desk."
          />

          <div className="space-y-6 relative pl-6 border-l-2 border-indigo-200 dark:border-indigo-900 ml-3">
            {/* Step 1: Application Registered */}
            <div className="relative">
              <div className="absolute -left-[33px] top-0.5 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-bold shadow-xs">
                ✓
              </div>
              <h5 className="text-sm font-bold text-foreground">
                1. Online Application Registered
              </h5>
              <p className="text-xs text-muted-foreground mt-0.5">
                Submitted successfully on {formattedSubmittedDate}.
              </p>
            </div>

            {/* Step 2: Document Verification */}
            <div className="relative">
              <div
                className={`absolute -left-[33px] top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow-xs ${
                  allDocsVerified || isApproved || isEnrolled
                    ? 'bg-emerald-500 text-white'
                    : hasDocCorrection
                      ? 'bg-rose-500 text-white'
                      : hasDocsUploaded
                        ? 'bg-amber-500 text-white'
                        : 'bg-muted text-muted-foreground border'
                }`}
              >
                {allDocsVerified || isApproved || isEnrolled ? '✓' : hasDocCorrection ? '!' : '2'}
              </div>
              <h5 className="text-sm font-bold text-foreground">
                2. Document &amp; Certificate Verification
              </h5>
              {hasDocCorrection ? (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
                  Action required: One or more documents require correction or re-upload. Please
                  check Document Center.
                </p>
              ) : allDocsVerified || isApproved || isEnrolled ? (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                  All submitted certificates verified and cleared by the admissions office desk.
                </p>
              ) : hasDocsUploaded ? (
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                  {uploadedDocs.length} documents uploaded. Currently under verification review.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Please upload required documents in the Document Center.
                </p>
              )}
            </div>

            {/* Step 3: Entrance Assessment & Interaction */}
            <div className="relative">
              <div
                className={`absolute -left-[33px] top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow-xs ${
                  hasAssessmentScore || isApproved || isEnrolled
                    ? 'bg-emerald-500 text-white'
                    : rawStatus === 'assessment_pending'
                      ? 'bg-amber-500 text-white'
                      : 'bg-muted text-muted-foreground border'
                }`}
              >
                {hasAssessmentScore || isApproved || isEnrolled ? '✓' : '3'}
              </div>
              <h5 className="text-sm font-bold text-foreground">
                3. Entrance Assessment &amp; Interaction
              </h5>
              {hasAssessmentScore ? (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                  Assessment completed. Result:{' '}
                  <span className="uppercase font-bold">
                    {currentAssessment?.result || (assessmentPassed ? 'Cleared' : 'Evaluated')}
                  </span>
                  {currentAssessment?.percentage !== null &&
                    currentAssessment?.percentage !== undefined && (
                      <span> ({currentAssessment.percentage}%)</span>
                    )}
                </p>
              ) : rawStatus === 'assessment_pending' ? (
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                  Assessment session scheduled / awaiting examiner score entry.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Stage pending — schedule will be notified by the evaluation desk.
                </p>
              )}
            </div>

            {/* Step 4: Admission Decision & Offer */}
            <div className="relative">
              <div
                className={`absolute -left-[33px] top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow-xs ${
                  isApproved || isEnrolled
                    ? 'bg-emerald-500 text-white'
                    : isWaitlisted
                      ? 'bg-amber-500 text-white'
                      : isRejected
                        ? 'bg-rose-500 text-white'
                        : 'bg-indigo-600 text-white animate-pulse'
                }`}
              >
                {isApproved || isEnrolled ? '✓' : isWaitlisted ? 'W' : isRejected ? '✕' : '4'}
              </div>
              <h5 className="text-sm font-bold text-foreground">
                4. Committee Decision &amp; Offer Status
              </h5>
              {isEnrolled ? (
                <div className="mt-2 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
                  <div className="flex items-center space-x-2 text-emerald-700 dark:text-emerald-300 font-bold text-xs">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>STUDENT ENROLLED — ACTIVE ENROLLMENT CONFIRMED</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {studentName} is actively enrolled in {gradeApplied}. Your parent-student
                    relationship is fully verified.
                  </p>
                  <Button
                    size="sm"
                    className="font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => navigate('/app/parent/dashboard')}
                  >
                    <Users className="w-3.5 h-3.5 mr-1.5" />
                    <span>View in My Children</span>
                    <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                  </Button>
                </div>
              ) : isApproved ? (
                <div className="mt-2 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2 text-emerald-700 dark:text-emerald-300 font-bold text-xs">
                      <Award className="w-4 h-4" />
                      <span>
                        {workflowState?.offer
                          ? `OFFER LETTER ${workflowState.offer.offer_number}`
                          : 'ADMISSION APPROVED — AWAITING OFFER RELEASE'}
                      </span>
                    </div>
                    {workflowState?.offer && (
                      <Badge variant="outline" className="text-[10px]">
                        Parent Response: {workflowState.offer.parent_response}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    The admissions committee has approved admission for {studentName} in{' '}
                    {gradeApplied}.
                  </p>
                  {workflowState?.fee_breakdown && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                      <div className="p-2 rounded bg-white/80 dark:bg-background/60">
                        <span className="block text-[10px] text-muted-foreground">
                          Original Q1 Fee
                        </span>
                        <span className="font-bold">
                          ₹
                          {Number(workflowState.fee_breakdown.original_q1_fee).toLocaleString(
                            'en-IN',
                          )}
                        </span>
                      </div>
                      <div className="p-2 rounded bg-white/80 dark:bg-background/60">
                        <span className="block text-[10px] text-muted-foreground">Scholarship</span>
                        <span className="font-bold text-emerald-700">
                          -₹
                          {Number(
                            workflowState.fee_breakdown.approved_scholarship_amount,
                          ).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="p-2 rounded bg-white/80 dark:bg-background/60">
                        <span className="block text-[10px] text-muted-foreground">Concession</span>
                        <span className="font-bold text-emerald-700">
                          -₹
                          {Number(
                            workflowState.fee_breakdown.approved_concession_amount,
                          ).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="p-2 rounded bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200">
                        <span className="block text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                          Final Q1 Payable
                        </span>
                        <span className="font-black text-indigo-700 dark:text-indigo-200">
                          ₹
                          {Number(workflowState.fee_breakdown.final_q1_payable).toLocaleString(
                            'en-IN',
                          )}
                        </span>
                      </div>
                    </div>
                  )}
                  {(workflowState?.offer?.offer_expiry_date ||
                    currentDecision?.offer_expiry_date) && (
                    <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                      Offer valid until:{' '}
                      {new Date(
                        workflowState?.offer?.offer_expiry_date ||
                          currentDecision.offer_expiry_date,
                      ).toLocaleDateString()}
                    </p>
                  )}

                  {!workflowState?.offer && workflowState?.fee_config_error && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 text-amber-800 dark:text-amber-300 text-xs">
                      <strong>Fee Configuration Pending:</strong> {workflowState.fee_config_error}
                    </div>
                  )}

                  {workflowState?.offer && workflowState.offer.parent_response === 'pending' && (
                    <div className="pt-1 flex flex-wrap items-center gap-2.5">
                      <Button
                        size="sm"
                        disabled={isAcceptingOffer}
                        onClick={handleAcceptOffer}
                        className="font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        <span>Accept Offer (Proceed to Q1 Payment)</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isAcceptingOffer}
                        onClick={handleDeclineOffer}
                        className="font-bold text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                      >
                        <span>Decline Offer</span>
                      </Button>
                    </div>
                  )}

                  {workflowState?.offer?.parent_response === 'accepted' && (
                    <div className="mt-2 p-3.5 rounded-xl bg-white dark:bg-background border border-indigo-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-black text-[10px] uppercase">
                            FINANCE + RAZORPAY
                          </span>
                          {workflowState?.confirmation_status && (
                            <span className="text-xs font-mono font-bold">
                              Enrollment: {workflowState.confirmation_status.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <Badge
                          className={
                            workflowState?.razorpay_payment_verified
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-600 text-white'
                          }
                        >
                          {workflowState?.razorpay_payment_verified
                            ? 'PAYMENT VERIFIED'
                            : 'PAYMENT PENDING'}
                        </Badge>
                      </div>

                      {!workflowState?.razorpay_payment_verified ? (
                        workflowState?.student?.student_id &&
                        workflowState?.first_term_due_ids?.length > 0 ? (
                          <RazorpayCheckout
                            useParentFeesApi
                            studentId={workflowState.student.student_id}
                            dueIds={workflowState.first_term_due_ids}
                            amountInRupees={
                              workflowState?.finance_payment?.remaining_payable_amount ??
                              workflowState?.fee_breakdown?.final_q1_payable ??
                              0
                            }
                            description={`First-Term Tuition Fee (${workflowState?.offer?.offer_number || appNumber})`}
                            notes={{
                              application_id: activeApplicationId || '',
                              enrollment_id: workflowState?.enrollment_id || '',
                            }}
                            buttonText={`Pay First-Term Fee via Razorpay (₹${Number(
                              workflowState?.finance_payment?.remaining_payable_amount ??
                                workflowState?.fee_breakdown?.final_q1_payable ??
                                0,
                            ).toLocaleString('en-IN')})`}
                            onSuccess={async () => {
                              dispatch(
                                apiSlice.util.invalidateTags([
                                  'ParentPortal',
                                  'Application',
                                  'Student',
                                  'Parent',
                                  'Enrollment',
                                ]),
                              );
                              toast.success(
                                'First-Term Fee Payment Verified – Complete Student Onboarding below!',
                              );
                              await Promise.all([refetchApps(), loadWorkflow()]);
                            }}
                          />
                        ) : (
                          <p className="text-xs text-amber-700">
                            Provisional enrollment and Finance fee assignment are being initialized.
                          </p>
                        )
                      ) : (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>
                            {workflowState?.student_enrolled
                              ? `First-Term Payment Verified & Final Registration Completed (Admission No: ${workflowState?.student?.admission_no}).`
                              : 'First-Term Fee Payment Verified – Complete Student Onboarding below.'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : isWaitlisted ? (
                <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                  Application Waitlisted.{' '}
                  {currentDecision?.waitlist_position
                    ? `Current Waitlist Position: #${currentDecision.waitlist_position}`
                    : 'Awaiting seat availability clearance.'}
                </p>
              ) : isRejected ? (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
                  Application Not Accepted.{' '}
                  {currentDecision?.reason
                    ? `Reason: ${currentDecision.reason}`
                    : 'Criteria not fulfilled.'}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Application is under committee review. Decision alerts will update here in real
                  time.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Onboarding Form & Final Enrollment (shown automatically once Razorpay Q1 payment is verified) */}
        {activeApplicationId && workflowState?.razorpay_payment_verified && (
          <ParentOnboardingFormCard
            applicationId={activeApplicationId}
            onEnrollmentCompleted={() => {
              loadWorkflow();
              refetchApps();
            }}
          />
        )}

        {/* Quick Action Navigation */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-border/60">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/app/admissions/documents?appId=${activeApplicationId}`)}
            className="w-full sm:w-auto font-bold text-xs"
          >
            <FileText className="w-3.5 h-3.5 mr-1.5" />
            <span>Document Center</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/app/admissions/fees?appId=${activeApplicationId}`)}
            className="w-full sm:w-auto font-bold text-xs"
          >
            <CreditCard className="w-3.5 h-3.5 mr-1.5" />
            <span>Fee Statement</span>
          </Button>
          <Button
            size="sm"
            onClick={() => navigate(`/app/admissions/view/${activeApplicationId}`)}
            className="w-full sm:w-auto font-bold text-xs shadow-sm"
          >
            <span>View Full Details</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
          </Button>
          {isApproved && !isEnrolled && workflowState?.offer?.parent_response === 'pending' && (
            <Button
              size="sm"
              disabled={isAcceptingOffer}
              onClick={handleAcceptOffer}
              className="w-full sm:w-auto font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              <span>Accept Offer</span>
            </Button>
          )}
          {isEnrolled && (
            <Button
              size="sm"
              onClick={() => navigate('/app/parent/dashboard')}
              className="w-full sm:w-auto font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
            >
              <Users className="w-3.5 h-3.5 mr-1.5" />
              <span>Go to My Children</span>
            </Button>
          )}
        </div>
      </Card>
    </PageContainer>
  );
}

export default ParentAdmissionStatusPage;
