import React, { useEffect, useMemo, useState } from 'react';
import {
  Send,
  FileSignature,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Award,
  CreditCard,
  UserCheck,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { admissionApi } from '../../../admission.api';
import { toast } from 'sonner';
import { useDispatch } from 'react-redux';
import { apiSlice } from '@/app/store/apiSlice';

interface OfferWorkspaceProps {
  applications: any[];
  isLoading: boolean;
  refetch: () => void;
  onSelectApp?: (id: string) => void;
}

export function OfferWorkspace({ applications, isLoading, refetch }: OfferWorkspaceProps) {
  const dispatch = useDispatch();
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [queueSearch, setQueueSearch] = useState('');
  const [template, setTemplate] = useState('Standard_Offer_2026');
  const [submitting, setSubmitting] = useState(false);
  const [workflow, setWorkflow] = useState<any>(null);
  const [loadingWorkflow, setLoadingWorkflow] = useState(false);

  // Scholarship & Concession Form State
  const [scholarshipName, setScholarshipName] = useState('Academic Merit Scholarship');
  const [scholarshipMode, setScholarshipMode] = useState<'percentage' | 'fixed_amount'>(
    'percentage',
  );
  const [scholarshipValue, setScholarshipValue] = useState<string>('0');
  const [scholarshipStatus, setScholarshipStatus] = useState<
    'recommended' | 'approved' | 'rejected'
  >('approved');
  const [concessionName, setConcessionName] = useState('Sibling / Special Concession');
  const [concessionMode, setConcessionMode] = useState<'percentage' | 'fixed_amount'>(
    'fixed_amount',
  );
  const [concessionValue, setConcessionValue] = useState<string>('0');
  const [concessionStatus, setConcessionStatus] = useState<'recommended' | 'approved' | 'rejected'>(
    'recommended',
  );
  const [feeOptions, setFeeOptions] = useState<{
    fee_structures: any[];
    all_published_fee_structures?: any[];
    installment_plans: any[];
  } | null>(null);
  const [selectedStructureId, setSelectedStructureId] = useState<string>('');
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');

  const offerApps = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return applications.filter((a) => {
      const st = (a.status || '').toLowerCase();
      const dec = (a.admission_decisions?.decision_status || '').toLowerCase();
      const isEligible =
        [
          'approved',
          'offered',
          'offer_issued',
          'offer_accepted',
          'offer_sent',
          'recommended',
          'enrolled',
        ].includes(st) || dec === 'approved';
      if (!isEligible) return false;
      if (!q) return true;
      return (
        (a.student_name || '').toLowerCase().includes(q) ||
        (a.application_number || '').toLowerCase().includes(q)
      );
    });
  }, [applications, queueSearch]);

  const activeApp = useMemo(() => {
    return applications.find((a) => a.id === selectedAppId) || null;
  }, [applications, selectedAppId]);

  const loadWorkflow = async (appId: string) => {
    setLoadingWorkflow(true);
    try {
      const [wfRes, fsRes]: any[] = await Promise.all([
        admissionApi.getOnboardingWorkflow(appId),
        admissionApi.getApplicationFeeStructures(appId).catch(() => null),
      ]);
      const data = wfRes?.data || wfRes;
      setWorkflow(data);
      const fsData = fsRes?.data || fsRes;
      if (fsData) {
        setFeeOptions(fsData);
        const allStructures =
          fsData.all_published_fee_structures && fsData.all_published_fee_structures.length > 0
            ? fsData.all_published_fee_structures
            : fsData.fee_structures || [];
        const preselectedId = data?.fee_breakdown?.fee_structure_id;
        if (preselectedId && allStructures.some((s: any) => s.fee_structure_id === preselectedId)) {
          setSelectedStructureId(preselectedId);
        } else if (
          selectedStructureId &&
          !allStructures.some((s: any) => s.fee_structure_id === selectedStructureId)
        ) {
          setSelectedStructureId('');
        }
        const preselectedPlanId = data?.fee_breakdown?.installment_plan_id;
        if (
          preselectedPlanId &&
          fsData.installment_plans?.some((p: any) => p.installment_plan_id === preselectedPlanId)
        ) {
          setSelectedPlanId(preselectedPlanId);
        } else if (!selectedPlanId && fsData.installment_plans?.[0]) {
          setSelectedPlanId(fsData.installment_plans[0].installment_plan_id);
        }
      }
      if (data?.scholarship_assessment) {
        const sa = data.scholarship_assessment;
        setScholarshipName(sa.scholarship_name || 'Academic Merit Scholarship');
        setScholarshipMode(sa.scholarship_mode || 'percentage');
        setScholarshipValue(String(sa.scholarship_value ?? 0));
        setScholarshipStatus(sa.scholarship_status || 'approved');
        setConcessionName(sa.concession_name || 'Sibling / Special Concession');
        setConcessionMode(sa.concession_mode || 'fixed_amount');
        setConcessionValue(String(sa.concession_value ?? 0));
        setConcessionStatus(sa.concession_status || 'recommended');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to load offer workflow');
      setWorkflow(null);
    } finally {
      setLoadingWorkflow(false);
    }
  };

  useEffect(() => {
    if (selectedAppId) {
      loadWorkflow(selectedAppId);
    } else {
      setWorkflow(null);
    }
  }, [selectedAppId]);

  const handleSaveScholarship = async () => {
    if (!selectedAppId) return;
    setSubmitting(true);
    try {
      await admissionApi.assessScholarship(selectedAppId, {
        scholarship_name: scholarshipName,
        scholarship_type: 'merit',
        scholarship_mode: scholarshipMode,
        scholarship_value: Number(scholarshipValue) || 0,
        scholarship_status: scholarshipStatus,
        concession_name: concessionName,
        concession_mode: concessionMode,
        concession_value: Number(concessionValue) || 0,
        concession_status: concessionStatus,
      });
      toast.success('Scholarship & concession assessment saved');
      await loadWorkflow(selectedAppId);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.error || err?.message || 'Failed to save scholarship assessment',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignFeeStructure = async () => {
    if (!selectedAppId || !selectedStructureId) {
      return toast.warning('Select a published fee structure first');
    }
    setSubmitting(true);
    try {
      const res: any = await admissionApi.assignApplicationFeeStructure(selectedAppId, {
        fee_structure_id: selectedStructureId,
        installment_plan_id: selectedPlanId || undefined,
      });
      const data = res?.data || res;
      toast.success(
        `Fee Structure assigned on Enrollment ${data?.enrollment_id?.slice(0, 8)} (${data?.dues_count || 0} dues generated)`,
      );
      await loadWorkflow(selectedAppId);
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to assign fee structure');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOfferAction = async (
    action: 'generate' | 'send' | 'accept' | 'reject' | 'cash_q1' | 'register',
  ) => {
    if (!selectedAppId) return toast.warning('Select candidate first');
    try {
      setSubmitting(true);
      if (action === 'generate') {
        await admissionApi.generateOfferWorkflow(selectedAppId, {
          template_id: template,
          expiry_days: 14,
          force_reissue: true,
          fee_structure_id: selectedStructureId || undefined,
          installment_plan_id: selectedPlanId || undefined,
        });
        toast.success('Offer letter & DEMO / MOCK PAYMENT request generated');
      } else if (action === 'send') {
        await admissionApi.sendOfferWorkflow(selectedAppId);
        toast.success('Offer letter & mock payment link sent to parent');
      } else if (action === 'accept') {
        await admissionApi.respondToOffer(selectedAppId, {
          response: 'accepted',
          remarks: 'Recorded by Admissions Officer',
        });
        toast.success('Offer marked accepted (registration still gated by Q1 mock payment)');
      } else if (action === 'reject') {
        await admissionApi.respondToOffer(selectedAppId, {
          response: 'declined',
          remarks: 'Declined by parent / officer override',
        });
        toast.success('Offer declined');
      } else if (action === 'cash_q1') {
        await admissionApi.recordQ1CashPayment(selectedAppId, {
          remarks: 'Authorized Cash Q1 settlement recorded by Admission/Finance Desk',
        });
        dispatch(
          apiSlice.util.invalidateTags([
            'Application',
            'Student',
            'Parent',
            'ParentPortal',
            'Enrollment',
            'FeePayment',
          ]),
        );
        toast.success('Cash Q1 Payment recorded in Finance & Onboarding unlocked for parent!');
      } else if (action === 'register') {
        const res: any = await admissionApi.confirmEnrolmentByAdmin(selectedAppId);
        const data = res?.data || res;
        dispatch(
          apiSlice.util.invalidateTags([
            'Application',
            'Student',
            'Parent',
            'ParentPortal',
            'Enrollment',
            'FeePayment',
          ]),
        );
        toast.success(
          `Final Enrolment Confirmed! Permanent Admission No: ${data?.student?.admission_no || 'Active'}`,
        );
      }
      await loadWorkflow(selectedAppId);
      refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Offer workflow action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fee = workflow?.fee_breakdown;
  const offer = workflow?.offer;
  const mockPay = workflow?.mock_payment;
  const gate = workflow?.registration_gate;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left Candidates List */}
      <div className="bg-white dark:bg-card p-5 border rounded-2xl shadow-sm space-y-4">
        <h3 className="text-xs font-black uppercase tracking-wider text-gray-800 dark:text-gray-200 flex items-center justify-between pb-2 border-b">
          <span>Approved &amp; Offers Queue</span>
          <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-muted text-[9px] font-black text-gray-700 dark:text-gray-300">
            {offerApps.length}
          </span>
        </h3>
        <input
          type="text"
          value={queueSearch}
          onChange={(e) => setQueueSearch(e.target.value)}
          placeholder="Search student or APP-..."
          className="w-full border rounded-lg px-2.5 py-1.5 text-xs bg-white dark:bg-background"
        />
        <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
          {isLoading ? (
            <p className="text-xs text-gray-400 animate-pulse">Loading list...</p>
          ) : offerApps.length === 0 ? (
            <p className="text-xs text-gray-400">No approved applicants ready for offer release.</p>
          ) : (
            offerApps.map((app) => {
              const isSelected = selectedAppId === app.id;
              return (
                <div
                  key={app.id}
                  onClick={() => setSelectedAppId(app.id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 text-indigo-900 dark:text-indigo-100 shadow-sm'
                      : 'hover:bg-gray-50 dark:hover:bg-muted/40 border-gray-100 dark:border-border text-gray-700 dark:text-gray-300'
                  }`}
                >
                  <p className="font-bold text-[11px] truncate">{app.student_name}</p>
                  <div className="flex justify-between items-center text-[9px] text-gray-400 font-bold uppercase mt-1">
                    <span>
                      {app.application_number || app.id.slice(0, 8)} • {app.grade_applied_for}
                    </span>
                    <span className="text-indigo-600 dark:text-indigo-400">{app.status}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Action Dashboard */}
      <div className="lg:col-span-2 bg-white dark:bg-card p-6 border rounded-2xl shadow-sm space-y-5">
        {activeApp ? (
          loadingWorkflow ? (
            <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" /> Loading Q1 fee, scholarship &amp; gate
              state...
            </div>
          ) : (
            <>
              <div className="pb-3 border-b flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-gray-900 dark:text-white">
                    {activeApp.student_name}
                  </h3>
                  <p className="text-xs text-gray-400 font-bold uppercase mt-0.5">
                    {activeApp.application_number || activeApp.id} • {activeApp.grade_applied_for}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {workflow?.enrollment_id && (
                    <Badge variant="outline" className="text-[10px] font-mono">
                      Enrollment: {workflow.enrollment_id.slice(0, 8)} (
                      {workflow.confirmation_status || 'provisional'})
                    </Badge>
                  )}
                  {workflow?.student_fee_assignment_id && (
                    <Badge variant="outline" className="text-[10px] font-mono">
                      Fee Assign: {workflow.student_fee_assignment_id.slice(0, 8)}
                    </Badge>
                  )}
                  {workflow?.student_enrolled ? (
                    <Badge className="bg-emerald-600 text-white text-[10px]">
                      Confirmed: {workflow?.student?.admission_no}
                    </Badge>
                  ) : workflow?.student_registered ? (
                    <Badge className="bg-indigo-600 text-white text-[10px]">
                      Provisional ({workflow?.student?.admission_no}) • Razorpay:{' '}
                      {workflow?.razorpay_payment_verified ? 'Verified' : 'Pending'} • Onboarding:{' '}
                      {workflow?.onboarding_status || 'locked'}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px]">
                      Pre-Registration
                    </Badge>
                  )}
                </div>
              </div>

              {/* Step 1: Simplified Cash Payment Approval */}
              <div className="p-4 border rounded-xl bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-indigo-600" /> 1. School Cash Payment
                    Confirmation
                  </h4>
                  <Badge
                    className={
                      gate?.razorpay_payment_verified
                        ? 'bg-emerald-600 text-white text-[10px]'
                        : 'bg-amber-600 text-white text-[10px]'
                    }
                  >
                    {gate?.razorpay_payment_verified
                      ? 'CASH PAYMENT CONFIRMED'
                      : 'CASH PAYMENT PENDING'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
                    <span className="block text-[10px] text-muted-foreground">Application ID</span>
                    <span className="font-mono font-bold">
                      {activeApp.application_number || activeApp.id.slice(0, 8)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
                    <span className="block text-[10px] text-muted-foreground">Grade</span>
                    <span className="font-bold">{activeApp.grade_applied_for}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
                    <span className="block text-[10px] text-muted-foreground">Amount Payable</span>
                    <span className="font-black text-indigo-700 dark:text-indigo-300">
                      ₹
                      {Number(
                        workflow?.finance_payment?.remaining_payable_amount ??
                          workflow?.fee_breakdown?.final_q1_payable ??
                          0,
                      ).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
                    <span className="block text-[10px] text-muted-foreground">Paid / Ref</span>
                    <span className="font-mono font-bold">
                      {workflow?.finance_payment?.latest_transaction?.gateway_transaction_id ||
                        'Pending'}
                    </span>
                  </div>
                </div>

                {!gate?.razorpay_payment_verified ? (
                  <Button
                    size="sm"
                    onClick={() => handleOfferAction('cash_q1')}
                    disabled={submitting || !gate?.decision_approved}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        Approving Cash Payment...
                      </>
                    ) : (
                      <>
                        <CreditCard className="w-3.5 h-3.5 mr-1.5" />
                        Approve Cash Payment (₹
                        {Number(
                          workflow?.finance_payment?.remaining_payable_amount ??
                            workflow?.fee_breakdown?.final_q1_payable ??
                            0,
                        ).toLocaleString('en-IN')}
                        )
                      </>
                    )}
                  </Button>
                ) : (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                    Cash payment recorded in Finance &amp; Parent Onboarding unlocked.
                  </p>
                )}
              </div>

              <details className="border rounded-xl p-3 bg-gray-50/40 dark:bg-muted/10">
                <summary className="text-xs font-bold uppercase text-gray-600 dark:text-gray-300 cursor-pointer">
                  Advanced Fee Structure, Scholarship &amp; Offer Options
                </summary>
                <div className="space-y-4 mt-3">
                  {/* Step 1: Scholarship & Concession Assessment */}
                  <div className="p-4 border rounded-xl bg-gray-50/50 dark:bg-muted/20 space-y-3">
                    <h4 className="text-xs font-black uppercase text-gray-700 dark:text-gray-200 flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-amber-500" /> 1. Scholarship &amp; Concession
                      Assessment
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                      <input
                        value={scholarshipName}
                        onChange={(e) => setScholarshipName(e.target.value)}
                        placeholder="Scholarship Name"
                        className="border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                      />
                      <div className="flex gap-1">
                        <select
                          value={scholarshipMode}
                          onChange={(e) => setScholarshipMode(e.target.value as any)}
                          className="border rounded-lg px-2 py-1.5 bg-white dark:bg-background"
                        >
                          <option value="percentage">%</option>
                          <option value="fixed_amount">INR</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          value={scholarshipValue}
                          onChange={(e) => setScholarshipValue(e.target.value)}
                          className="w-full border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                        />
                      </div>
                      <select
                        value={scholarshipStatus}
                        onChange={(e) => setScholarshipStatus(e.target.value as any)}
                        className="border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                      >
                        <option value="recommended">Recommended (Not Applied)</option>
                        <option value="approved">Approved (Applied to Q1)</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                      <input
                        value={concessionName}
                        onChange={(e) => setConcessionName(e.target.value)}
                        placeholder="Concession Name"
                        className="border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                      />
                      <div className="flex gap-1">
                        <select
                          value={concessionMode}
                          onChange={(e) => setConcessionMode(e.target.value as any)}
                          className="border rounded-lg px-2 py-1.5 bg-white dark:bg-background"
                        >
                          <option value="fixed_amount">INR</option>
                          <option value="percentage">%</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          value={concessionValue}
                          onChange={(e) => setConcessionValue(e.target.value)}
                          className="w-full border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                        />
                      </div>
                      <select
                        value={concessionStatus}
                        onChange={(e) => setConcessionStatus(e.target.value as any)}
                        className="border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                      >
                        <option value="recommended">Recommended (Not Applied)</option>
                        <option value="approved">Approved (Applied to Q1)</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleSaveScholarship}
                      disabled={submitting}
                      className="text-xs"
                    >
                      Save Scholarship &amp; Recalculate Q1 Fee
                    </Button>
                  </div>

                  {/* Step 2: First-Quarter Fee Breakdown */}
                  <div className="p-4 border rounded-xl space-y-2.5">
                    <h4 className="text-xs font-black uppercase text-gray-700 dark:text-gray-200 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-indigo-500" /> 2. First-Quarter Fee
                      Calculation
                    </h4>
                    {workflow?.fee_config_error ? (
                      <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{workflow.fee_config_error}</span>
                      </div>
                    ) : fee ? (
                      <div className="text-xs space-y-1.5">
                        <p className="text-[11px] text-muted-foreground">
                          Structure: <strong>{fee.fee_structure_name}</strong> • {fee.term_name} (
                          {fee.q1_percentage}%)
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                          <div className="p-2.5 rounded-lg bg-muted/40">
                            <span className="block text-[10px] text-muted-foreground">
                              Original Q1 Fee
                            </span>
                            <span className="font-bold">
                              ₹{fee.original_q1_fee.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30">
                            <span className="block text-[10px] text-muted-foreground">
                              Approved Scholarship
                            </span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              -₹{fee.approved_scholarship_amount.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30">
                            <span className="block text-[10px] text-muted-foreground">
                              Approved Concession
                            </span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              -₹{fee.approved_concession_amount.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200">
                            <span className="block text-[10px] text-indigo-700 dark:text-indigo-300 font-bold">
                              Final Q1 Payable
                            </span>
                            <span className="font-black text-indigo-700 dark:text-indigo-200">
                              ₹{fee.final_q1_payable.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {/* Admin-Driven Finance Fee Structure Assignment */}
                    {feeOptions && (
                      <div className="pt-3 mt-2 border-t space-y-2 text-xs">
                        <p className="font-bold text-gray-700 dark:text-gray-200">
                          Assign Published Finance Fee Structure (uses provisional enrollment_id)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <select
                            value={selectedStructureId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setSelectedStructureId(nextId);
                              const allStructures =
                                feeOptions.all_published_fee_structures &&
                                feeOptions.all_published_fee_structures.length > 0
                                  ? feeOptions.all_published_fee_structures
                                  : feeOptions.fee_structures || [];
                              const chosen = allStructures.find(
                                (f: any) => f.fee_structure_id === nextId,
                              );
                              if (
                                chosen?.academic_year_id &&
                                feeOptions.installment_plans?.length
                              ) {
                                const matchingPlan = feeOptions.installment_plans.find(
                                  (p: any) => p.academic_year_id === chosen.academic_year_id,
                                );
                                if (matchingPlan) {
                                  setSelectedPlanId(matchingPlan.installment_plan_id);
                                }
                              }
                            }}
                            className="border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                          >
                            <option value="">Select Fee Structure...</option>
                            {(feeOptions.all_published_fee_structures &&
                            feeOptions.all_published_fee_structures.length > 0
                              ? feeOptions.all_published_fee_structures
                              : feeOptions.fee_structures || []
                            ).map((fs: any) => (
                              <option key={fs.fee_structure_id} value={fs.fee_structure_id}>
                                {fs.name} ({fs.grade_name || 'Grade'}
                                {fs.academic_year_name ? ` • ${fs.academic_year_name}` : ''})
                              </option>
                            ))}
                          </select>
                          <select
                            value={selectedPlanId}
                            onChange={(e) => setSelectedPlanId(e.target.value)}
                            className="border rounded-lg px-2.5 py-1.5 bg-white dark:bg-background"
                          >
                            <option value="">Default Published Installment Plan...</option>
                            {(feeOptions.installment_plans || []).map((ip: any) => (
                              <option key={ip.installment_plan_id} value={ip.installment_plan_id}>
                                {ip.plan_name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            onClick={handleAssignFeeStructure}
                            disabled={submitting || !selectedStructureId}
                            className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                          >
                            {workflow?.student_fee_assignment_id
                              ? 'Verify / Re-Sync Fee Assignment'
                              : 'Assign Fee Structure'}
                          </Button>
                          {workflow?.finance_payment?.fee_assigned && (
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                              Due: ₹
                              {Number(
                                workflow.finance_payment.total_due_amount || 0,
                              ).toLocaleString('en-IN')}{' '}
                              • Paid: ₹
                              {Number(
                                workflow.finance_payment.total_paid_amount || 0,
                              ).toLocaleString('en-IN')}{' '}
                              • Outstanding: ₹
                              {Number(
                                workflow.finance_payment.remaining_payable_amount || 0,
                              ).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Step 3: Offer Letter & Mock Payment Request */}
                  <div className="p-4 border rounded-xl bg-gray-50/50 dark:bg-muted/20 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-black uppercase text-gray-700 dark:text-gray-200 flex items-center gap-1.5">
                        <FileSignature className="w-4 h-4 text-indigo-500" /> 3. Offer Letter &amp;
                        Mock Payment Request
                      </h4>
                      {offer && (
                        <Badge variant="outline" className="text-[10px]">
                          {offer.offer_number} • Delivery: {offer.delivery_status} • Parent:{' '}
                          {offer.parent_response}
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-1 text-xs">
                      <label className="text-[10px] font-bold text-gray-400 uppercase">
                        Offer Letter Template
                      </label>
                      <select
                        value={template}
                        onChange={(e) => setTemplate(e.target.value)}
                        className="w-full border rounded-lg p-2 bg-white dark:bg-background h-9"
                      >
                        <option value="Standard_Offer_2026">
                          Standard Offer Letter - Academic Year 2026-27
                        </option>
                        <option value="Scholarship_Offer_2026">
                          Merit Scholarship Offer Letter
                        </option>
                        <option value="Conditional_Offer_2026">
                          Conditional Admission Offer Letter
                        </option>
                      </select>
                    </div>

                    {mockPay && (
                      <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-black text-[10px] uppercase px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 mr-2">
                            {mockPay.label}
                          </span>
                          <span className="font-mono font-bold">
                            {mockPay.mock_payment_reference}
                          </span>
                          <span className="ml-2 text-muted-foreground">
                            Amount: ₹{Number(mockPay.amount).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <Badge
                          className={
                            mockPay.status === 'verified'
                              ? 'bg-emerald-600 text-white'
                              : mockPay.status === 'failed'
                                ? 'bg-rose-600 text-white'
                                : 'bg-amber-600 text-white'
                          }
                        >
                          {mockPay.status}
                        </Badge>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => handleOfferAction('generate')}
                        disabled={submitting || Boolean(workflow?.fee_config_error)}
                        className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        Generate Offer &amp; Mock Payment
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOfferAction('send')}
                        disabled={submitting || !offer}
                        className="text-xs"
                      >
                        <Send className="w-3.5 h-3.5 mr-1" /> Send Offer to Parent
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOfferAction('accept')}
                        disabled={submitting || !offer}
                        className="text-xs text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Mark Offer Accepted
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOfferAction('reject')}
                        disabled={submitting || !offer}
                        className="text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" /> Mark Offer Declined
                      </Button>
                    </div>
                  </div>
                </div>
              </details>

              {/* Step 4: Strict Registration Gate */}
              <div className="p-4 border rounded-xl space-y-3">
                <h4 className="text-xs font-black uppercase text-gray-700 dark:text-gray-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" /> 4. Student Registration Gate
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div
                    className={`p-2 rounded border ${gate?.decision_approved ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-muted/30'}`}
                  >
                    1. Approved: {gate?.decision_approved ? 'Completed' : 'Pending'}
                  </div>
                  <div
                    className={`p-2 rounded border ${gate?.offer_accepted ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-muted/30'}`}
                  >
                    2. Offer Accepted: {gate?.offer_accepted ? 'Completed' : 'Pending'}
                  </div>
                  <div
                    className={`p-2 rounded border ${gate?.razorpay_payment_verified ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}
                  >
                    3. Q1 Payment: {gate?.razorpay_payment_verified ? 'Paid' : 'Pending'}
                  </div>
                  <div
                    className={`p-2 rounded border ${workflow?.finance_payment?.latest_transaction?.payment_transaction_id ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-muted/30'}`}
                  >
                    4. Receipt:{' '}
                    {workflow?.finance_payment?.latest_transaction?.payment_transaction_id
                      ? 'Generated'
                      : 'Pending'}
                  </div>
                  <div
                    className={`p-2 rounded border ${workflow?.onboarding_status === 'submitted' || workflow?.onboarding_status === 'completed' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}
                  >
                    5. Onboarding:{' '}
                    {workflow?.onboarding_status === 'completed'
                      ? 'Completed'
                      : workflow?.onboarding_status === 'submitted'
                        ? 'Submitted'
                        : 'Pending'}
                  </div>
                  <div
                    className={`p-2 rounded border ${workflow?.onboarding_status === 'submitted' || workflow?.onboarding_status === 'completed' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-muted/30'}`}
                  >
                    6. Consent Form:{' '}
                    {workflow?.onboarding_status === 'submitted' ||
                    workflow?.onboarding_status === 'completed'
                      ? 'Completed'
                      : 'Pending'}
                  </div>
                  <div
                    className={`p-2 rounded border ${workflow?.student_enrolled ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-muted/30'}`}
                  >
                    7. Docs &amp; Review:{' '}
                    {workflow?.student_enrolled ? 'Verified' : 'Checked on Confirm'}
                  </div>
                  <div
                    className={`p-2 rounded border ${workflow?.student_enrolled ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-indigo-50 border-indigo-200 text-indigo-800'}`}
                  >
                    8. Final Enrolment:{' '}
                    {workflow?.student_enrolled
                      ? 'ENROLLED'
                      : 'Auto-Registers on Onboarding Submit'}
                  </div>
                </div>
                {workflow?.cash_payment_request?.status === 'pending' && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-amber-900 dark:text-amber-200">
                      <strong>Pending Cash Request:</strong>{' '}
                      <span className="font-mono">
                        {workflow.cash_payment_request.request_reference}
                      </span>{' '}
                      • ₹{Number(workflow.cash_payment_request.amount).toLocaleString('en-IN')}{' '}
                      requested by parent
                    </span>
                    <Badge className="bg-amber-600 text-white text-[10px]">
                      AWAITING FINANCE CONFIRMATION
                    </Badge>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => handleOfferAction('register')}
                    disabled={submitting || !gate?.unlocked || workflow?.student_enrolled}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <UserCheck className="w-3.5 h-3.5 mr-1.5" />
                    {workflow?.student_enrolled
                      ? `Enrolment Confirmed (${workflow?.student?.admission_no})`
                      : 'Confirm Final Enrolment'}
                  </Button>
                </div>
              </div>
            </>
          )
        ) : (
          <div className="py-24 text-center border-2 border-dashed rounded-xl bg-gray-50/50 dark:bg-muted/20">
            <Send className="w-12 h-12 text-gray-300 mx-auto mb-2" />
            <p className="text-xs text-gray-400 font-bold">
              Select an approved candidate to assess scholarship, calculate Q1 fee, issue offer
              &amp; mock payment, and manage student registration.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default OfferWorkspace;
