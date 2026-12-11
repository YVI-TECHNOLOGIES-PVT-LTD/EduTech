import React, { useState } from 'react';
import {
  CreditCard,
  Receipt,
  Download,
  CheckCircle2,
  Printer,
  AlertCircle,
  Clock,
  Building2,
  Users,
  RefreshCw,
  Plus,
  ArrowRight,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useActiveAdmissionApplication } from '../../hooks/useActiveAdmissionApplication';
import { ActiveApplicationBanner } from '../../components/ActiveApplicationBanner';
import {
  useGetApplicationFeeQuery,
  useGetApplicationReceiptQuery,
  useRecordApplicationPaymentMutation,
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
import { admissionApi } from '../../admission.api';
import { ParentOnboardingFormCard } from '../../components/ParentOnboardingFormCard';
import { RazorpayCheckout } from '@/components/RazorpayCheckout';
import { toast } from 'sonner';
import { useDispatch } from 'react-redux';
import { apiSlice } from '@/app/store/apiSlice';
import { apiClient } from '@/lib/api-client';
import { useReactToPrint } from 'react-to-print';

export function ParentFeePaymentPage() {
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
    data: feeData,
    isLoading: isFeeLoading,
    isFetching: isFeeFetching,
    refetch: refetchFee,
  } = useGetApplicationFeeQuery(activeApplicationId, {
    skip: !activeApplicationId,
    refetchOnMountOrArgChange: true,
  });

  const {
    data: receiptData,
    isLoading: isReceiptLoading,
    isFetching: isReceiptFetching,
    refetch: refetchReceipt,
  } = useGetApplicationReceiptQuery(activeApplicationId, {
    skip: !activeApplicationId,
    refetchOnMountOrArgChange: true,
  });

  const [recordPayment, { isLoading: isPaying }] = useRecordApplicationPaymentMutation();

  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentModeSelected, setPaymentModeSelected] = useState<'upi' | 'card' | 'bank_transfer'>(
    'upi',
  );
  const [payError, setPayError] = useState<string | null>(null);
  const [workflowState, setWorkflowState] = useState<any>(null);
  const [workflowLoading, setWorkflowLoading] = useState(false);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [q1Loading, setQ1Loading] = useState(false);
  const [q1Error, setQ1Error] = useState<string | null>(null);
  const [mockMethod, setMockMethod] = useState('mock_upi');
  const [q1Receipt, setQ1Receipt] = useState<any | null>(null);
  const [showQ1ReceiptModal, setShowQ1ReceiptModal] = useState(false);
  const [loadingQ1Receipt, setLoadingQ1Receipt] = useState(false);
  const q1ReceiptPrintRef = React.useRef<HTMLDivElement>(null);
  const dispatch = useDispatch();

  const handlePrintQ1Receipt = useReactToPrint({
    contentRef: q1ReceiptPrintRef,
    documentTitle: `Receipt_${q1Receipt?.receipt_number || appNumber || 'FirstTerm'}`,
  });

  const handleViewQ1Receipt = React.useCallback(
    async (transactionId?: string, autoPrint = false) => {
      const targetTxId =
        transactionId || workflowState?.finance_payment?.latest_transaction?.payment_transaction_id;
      if (!targetTxId) {
        toast.info('Receipt is available for verified Razorpay transactions.');
        return;
      }
      setLoadingQ1Receipt(true);
      try {
        const res = await apiClient.get(`/fees/my/receipts/${targetTxId}`);
        const data = res?.data?.data || res?.data;
        if (data) {
          setQ1Receipt(data);
          setShowQ1ReceiptModal(true);
          if (autoPrint) {
            setTimeout(() => handlePrintQ1Receipt(), 250);
          }
        }
      } catch (err: any) {
        toast.error(err?.response?.data?.message || 'Unable to load official Finance receipt.');
      } finally {
        setLoadingQ1Receipt(false);
      }
    },
    [
      workflowState?.finance_payment?.latest_transaction?.payment_transaction_id,
      handlePrintQ1Receipt,
    ],
  );

  const loadWorkflow = React.useCallback(async () => {
    if (!activeApplicationId) return;
    setWorkflowLoading(true);
    setWorkflowError(null);
    try {
      const res: any = await admissionApi.getOnboardingWorkflow(activeApplicationId);
      setWorkflowState(res?.data || res);
    } catch (err: any) {
      setWorkflowError(
        err?.response?.data?.error || err?.message || 'Unable to load First-Term Tuition workflow',
      );
    } finally {
      setWorkflowLoading(false);
    }
  }, [activeApplicationId]);

  React.useEffect(() => {
    loadWorkflow();
  }, [loadWorkflow]);

  const handleAcceptQ1Offer = async () => {
    if (!activeApplicationId) return;
    setQ1Loading(true);
    setQ1Error(null);
    try {
      await admissionApi.respondToOffer(activeApplicationId, {
        response: 'accepted',
        remarks: 'Accepted from Fee Payment page',
      });
      toast.success(
        'Offer accepted & provisional enrollment ready! Complete Razorpay payment below.',
      );
      await loadWorkflow();
      refetchApps();
      refetchFee();
      refetchReceipt();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Failed to accept offer';
      setQ1Error(msg);
      toast.error(msg);
    } finally {
      setQ1Loading(false);
    }
  };

  const handleRequestQ1Cash = async () => {
    if (!activeApplicationId) return;
    setQ1Loading(true);
    setQ1Error(null);
    try {
      const res: any = await admissionApi.requestQ1CashPayment(activeApplicationId, {
        remarks: 'Parent requested cash payment at School Finance Desk',
      });
      const data = res?.data || res;
      if (data?.cash_payment_request) {
        setWorkflowState((prev: any) =>
          prev ? { ...prev, cash_payment_request: data.cash_payment_request } : prev,
        );
      }
      toast.success(
        `Cash payment request created (${data?.cash_payment_request?.request_reference || 'Pending'}). Visit the School Finance Desk to settle.`,
      );
      await loadWorkflow();
    } catch (err: any) {
      const msg =
        err?.response?.data?.error || err?.message || 'Failed to create cash payment request';
      setQ1Error(msg);
      toast.error(msg);
    } finally {
      setQ1Loading(false);
    }
  };

  const handleSimulateQ1Payment = async (outcome: 'successful' | 'failed' | 'cancelled') => {
    if (!activeApplicationId) return;
    setQ1Loading(true);
    try {
      const res: any = await admissionApi.simulateMockPayment(activeApplicationId, {
        outcome,
        mock_payment_reference: workflowState?.mock_payment?.mock_payment_reference,
        payment_method: mockMethod,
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
            : 'DEMO / MOCK PAYMENT verified by backend! Student registration unlocked.',
        );
      } else if (outcome === 'failed') {
        toast.error('Mock payment failed. Student remains unregistered.');
      } else {
        toast.warning('Mock payment cancelled.');
      }
      await Promise.all([loadWorkflow(), refetchApps(), refetchFee(), refetchReceipt()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Mock payment simulation failed');
    } finally {
      setQ1Loading(false);
    }
  };

  // Reset modal and error state whenever active application changes or resets
  React.useEffect(() => {
    setShowReceiptModal(false);
    setShowPaymentModal(false);
    setPayError(null);
  }, [activeApplicationId]);

  if (isAppLoading) {
    return (
      <PageContainer variant="default">
        <div className="p-12 text-center space-y-3">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-muted-foreground">Loading fee statement...</p>
        </div>
        {/* Official Finance Q1 Tuition Receipt Modal */}
        {showQ1ReceiptModal && q1Receipt && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
              <div ref={q1ReceiptPrintRef} className="space-y-4 p-2">
                <div className="flex items-start justify-between border-b border-border pb-4">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
                      {q1Receipt.org_name || 'EduLyfe School'} • Official Tuition Receipt
                    </span>
                    <h3 className="text-lg font-black text-foreground mt-0.5">
                      {q1Receipt.receipt_number || q1Receipt.receipt_no}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Issued:{' '}
                      {q1Receipt.receipt_date
                        ? new Date(q1Receipt.receipt_date).toLocaleString('en-IN')
                        : 'Verified'}
                    </p>
                  </div>
                  <Badge className="bg-emerald-600 text-white text-[10px]">
                    {q1Receipt.status || 'GENERATED'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-muted/40 p-4 rounded-2xl border border-border">
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Student
                    </span>
                    <span className="font-bold text-foreground">{q1Receipt.student_name}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Application / Admission No
                    </span>
                    <span className="font-mono font-bold text-foreground">
                      {q1Receipt.admission_no || q1Receipt.application_number || appNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Grade &amp; Academic Year
                    </span>
                    <span className="font-semibold text-foreground">
                      {q1Receipt.grade_name} • {q1Receipt.academic_year_name}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Fee Structure / Term
                    </span>
                    <span className="font-semibold text-foreground">
                      {q1Receipt.fee_structure_name || q1Receipt.obligation_description} (
                      {q1Receipt.installment_term || 'Term 1'})
                    </span>
                  </div>
                  {q1Receipt.parent_name && (
                    <div className="col-span-2">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                        Parent / Payer
                      </span>
                      <span className="font-semibold text-foreground">
                        {q1Receipt.parent_name}
                        {q1Receipt.parent_email ? ` (${q1Receipt.parent_email})` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="border-t border-b border-dashed border-border py-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Amount Paid</span>
                    <span className="font-black text-base text-emerald-700">
                      ₹
                      {Number(q1Receipt.amount || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Payment Method</span>
                    <span className="uppercase font-semibold">
                      {q1Receipt.payment_method || 'Razorpay'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Gateway Payment Ref</span>
                    <span className="font-mono">
                      {q1Receipt.gateway_payment_id || q1Receipt.transaction_reference || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowQ1ReceiptModal(false)}
                  className="text-xs font-bold"
                >
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => handlePrintQ1Receipt()}
                  className="text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Download / Print PDF
                </Button>
              </div>
            </div>
          </div>
        )}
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
            <h3 className="text-sm font-bold text-foreground">Failed to load fee statement</h3>
            <p className="text-xs text-muted-foreground mt-1">
              Unable to retrieve your admission applications. Please try again.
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
        {/* Official Finance Q1 Tuition Receipt Modal */}
        {showQ1ReceiptModal && q1Receipt && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
              <div ref={q1ReceiptPrintRef} className="space-y-4 p-2">
                <div className="flex items-start justify-between border-b border-border pb-4">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
                      {q1Receipt.org_name || 'EduLyfe School'} • Official Tuition Receipt
                    </span>
                    <h3 className="text-lg font-black text-foreground mt-0.5">
                      {q1Receipt.receipt_number || q1Receipt.receipt_no}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Issued:{' '}
                      {q1Receipt.receipt_date
                        ? new Date(q1Receipt.receipt_date).toLocaleString('en-IN')
                        : 'Verified'}
                    </p>
                  </div>
                  <Badge className="bg-emerald-600 text-white text-[10px]">
                    {q1Receipt.status || 'GENERATED'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-muted/40 p-4 rounded-2xl border border-border">
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Student
                    </span>
                    <span className="font-bold text-foreground">{q1Receipt.student_name}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Application / Admission No
                    </span>
                    <span className="font-mono font-bold text-foreground">
                      {q1Receipt.admission_no || q1Receipt.application_number || appNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Grade &amp; Academic Year
                    </span>
                    <span className="font-semibold text-foreground">
                      {q1Receipt.grade_name} • {q1Receipt.academic_year_name}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Fee Structure / Term
                    </span>
                    <span className="font-semibold text-foreground">
                      {q1Receipt.fee_structure_name || q1Receipt.obligation_description} (
                      {q1Receipt.installment_term || 'Term 1'})
                    </span>
                  </div>
                  {q1Receipt.parent_name && (
                    <div className="col-span-2">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                        Parent / Payer
                      </span>
                      <span className="font-semibold text-foreground">
                        {q1Receipt.parent_name}
                        {q1Receipt.parent_email ? ` (${q1Receipt.parent_email})` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="border-t border-b border-dashed border-border py-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Amount Paid</span>
                    <span className="font-black text-base text-emerald-700">
                      ₹
                      {Number(q1Receipt.amount || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Payment Method</span>
                    <span className="uppercase font-semibold">
                      {q1Receipt.payment_method || 'Razorpay'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Gateway Payment Ref</span>
                    <span className="font-mono">
                      {q1Receipt.gateway_payment_id || q1Receipt.transaction_reference || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowQ1ReceiptModal(false)}
                  className="text-xs font-bold"
                >
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => handlePrintQ1Receipt()}
                  className="text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Download / Print PDF
                </Button>
              </div>
            </div>
          </div>
        )}
      </PageContainer>
    );
  }

  if (!activeApplication) {
    return (
      <PageContainer variant="default">
        <PageHeader
          title="Fee Statement & Transaction Receipts"
          description="Audit application processing fees, online UPI settlements, and payment receipt records."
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
          description="You need an active admission application to view fee statements and receipts."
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
        {/* Official Finance Q1 Tuition Receipt Modal */}
        {showQ1ReceiptModal && q1Receipt && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
              <div ref={q1ReceiptPrintRef} className="space-y-4 p-2">
                <div className="flex items-start justify-between border-b border-border pb-4">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
                      {q1Receipt.org_name || 'EduLyfe School'} • Official Tuition Receipt
                    </span>
                    <h3 className="text-lg font-black text-foreground mt-0.5">
                      {q1Receipt.receipt_number || q1Receipt.receipt_no}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Issued:{' '}
                      {q1Receipt.receipt_date
                        ? new Date(q1Receipt.receipt_date).toLocaleString('en-IN')
                        : 'Verified'}
                    </p>
                  </div>
                  <Badge className="bg-emerald-600 text-white text-[10px]">
                    {q1Receipt.status || 'GENERATED'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-muted/40 p-4 rounded-2xl border border-border">
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Student
                    </span>
                    <span className="font-bold text-foreground">{q1Receipt.student_name}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Application / Admission No
                    </span>
                    <span className="font-mono font-bold text-foreground">
                      {q1Receipt.admission_no || q1Receipt.application_number || appNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Grade &amp; Academic Year
                    </span>
                    <span className="font-semibold text-foreground">
                      {q1Receipt.grade_name} • {q1Receipt.academic_year_name}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Fee Structure / Term
                    </span>
                    <span className="font-semibold text-foreground">
                      {q1Receipt.fee_structure_name || q1Receipt.obligation_description} (
                      {q1Receipt.installment_term || 'Term 1'})
                    </span>
                  </div>
                  {q1Receipt.parent_name && (
                    <div className="col-span-2">
                      <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                        Parent / Payer
                      </span>
                      <span className="font-semibold text-foreground">
                        {q1Receipt.parent_name}
                        {q1Receipt.parent_email ? ` (${q1Receipt.parent_email})` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="border-t border-b border-dashed border-border py-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Amount Paid</span>
                    <span className="font-black text-base text-emerald-700">
                      ₹
                      {Number(q1Receipt.amount || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Payment Method</span>
                    <span className="uppercase font-semibold">
                      {q1Receipt.payment_method || 'Razorpay'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Gateway Payment Ref</span>
                    <span className="font-mono">
                      {q1Receipt.gateway_payment_id || q1Receipt.transaction_reference || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowQ1ReceiptModal(false)}
                  className="text-xs font-bold"
                >
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => handlePrintQ1Receipt()}
                  className="text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Download / Print PDF
                </Button>
              </div>
            </div>
          </div>
        )}
      </PageContainer>
    );
  }

  // Identity-safe derivation: only accept data verified to belong to activeApplicationId
  const isMatchingFee = Boolean(feeData && feeData.application_id === activeApplicationId);
  const currentFee = isMatchingFee ? feeData : null;

  const isMatchingReceipt = Boolean(
    receiptData &&
    (receiptData.application_id === activeApplicationId ||
      (receiptData.application_number &&
        activeApplication?.application_number &&
        receiptData.application_number === activeApplication.application_number)),
  );
  const currentReceipt = isMatchingReceipt ? receiptData : null;

  const isFeeDataLoading = isFeeLoading || (isFeeFetching && !currentFee);

  // Authoritative dynamic calculations derived exclusively from identity-guarded current objects
  const statusCandidates = [
    currentReceipt?.payment_status,
    currentFee?.payment?.payment_status,
    currentFee?.payment_status,
    activeApplication.payment?.payment_status,
    activeApplication.admission_fee_payments?.payment_status,
    activeApplication.is_fee_paid ? 'paid' : undefined,
  ]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.toLowerCase());

  const settledStatus = statusCandidates.find((s) => ['paid', 'settled', 'waived'].includes(s));
  const rawPayStatus = settledStatus || statusCandidates[0] || 'pending';

  const isPaid =
    rawPayStatus === 'paid' ||
    rawPayStatus === 'settled' ||
    activeApplication.status === 'enrolled';
  const isWaived = rawPayStatus === 'waived';
  const isFailed = rawPayStatus === 'failed';
  const isRefunded = rawPayStatus === 'refunded';
  const isPending = !isPaid && !isWaived && !isFailed && !isRefunded;

  const appFee = currentFee?.application_fee ?? activeApplication.payment?.amount ?? 500;
  const processingFee = currentFee?.processing_fee ?? 0;
  const totalFee = currentFee?.total_fee ?? appFee + processingFee;
  const currencySymbol = currentFee?.currency === 'USD' ? '$' : '₹';

  const txnRef =
    currentFee?.payment?.transaction_reference ||
    currentReceipt?.transaction_reference ||
    activeApplication.payment?.transaction_reference ||
    (isPaid ? `TXN-${activeApplicationId.slice(0, 8).toUpperCase()}` : 'N/A');

  const paymentMode =
    currentFee?.payment?.payment_mode?.toUpperCase() ||
    currentReceipt?.payment_mode?.toUpperCase() ||
    activeApplication.payment?.payment_mode?.toUpperCase() ||
    (isPaid ? 'ONLINE UPI' : 'PAYMENT PENDING');

  const paymentDate =
    currentFee?.payment?.payment_date ||
    currentReceipt?.payment_date ||
    activeApplication.payment?.payment_date ||
    activeApplication.application_date ||
    activeApplication.created_at;

  const formattedDate = paymentDate ? new Date(paymentDate).toLocaleDateString() : 'N/A';

  const getStatusBadge = () => {
    if (isPaid) {
      return (
        <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" /> SETTLED
        </span>
      );
    }
    if (isWaived) {
      return (
        <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 px-3 py-1 rounded-full border border-indigo-200 dark:border-indigo-800 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" /> WAIVED
        </span>
      );
    }
    if (isFailed) {
      return (
        <span className="text-[10px] font-black uppercase tracking-wider bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 px-3 py-1 rounded-full border border-red-200 dark:border-red-800 flex items-center gap-1">
          <AlertCircle className="w-3 h-3" /> FAILED
        </span>
      );
    }
    return (
      <span className="text-[10px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 px-3 py-1 rounded-full border border-amber-200 dark:border-amber-800 flex items-center gap-1">
        <Clock className="w-3 h-3" /> PENDING
      </span>
    );
  };

  const handleConfirmPayment = async () => {
    if (!activeApplicationId) return;
    setPayError(null);
    try {
      await recordPayment({
        applicationId: activeApplicationId,
        amount: totalFee,
        payment_mode: paymentModeSelected,
        payment_status: 'paid',
      }).unwrap();
      await refetchFee();
      await refetchReceipt();
      await refetchApps();
      setShowPaymentModal(false);
      setShowReceiptModal(true);
    } catch (err: any) {
      setPayError(
        err?.data?.message || err?.message || 'Payment processing failed. Please try again.',
      );
    }
  };

  return (
    <PageContainer variant="default">
      {/* Canonical Page Header */}
      <PageHeader
        title="Fee Statement & Transaction Receipts"
        description="Audit application processing fees, online UPI settlements, and payment receipt records."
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

      {/* First-Term Tuition Offer & Razorpay Payment Card */}
      {!workflowState && workflowLoading && (
        <Card className="p-5 border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 flex items-center gap-2 text-xs text-indigo-700">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>Loading First-Term Tuition Fee &amp; Offer Settlement...</span>
        </Card>
      )}
      {!workflowState && workflowError && !workflowLoading && (
        <Card className="p-4 border border-rose-200 bg-rose-50/60 text-xs text-rose-700 flex items-center justify-between gap-2">
          <span>{workflowError}</span>
          <Button size="sm" variant="outline" onClick={loadWorkflow} className="text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Retry
          </Button>
        </Card>
      )}
      {workflowState?.decision_status === 'approved' && (
        <Card className="p-5 border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-black text-[10px] uppercase mr-2">
                ADMISSION FEE PAYMENT
              </span>
              <span className="text-sm font-black text-gray-900 dark:text-white">
                School Cash Payment &amp; Student Onboarding
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {workflowState?.confirmation_status && (
                <Badge
                  className={
                    workflowState.confirmation_status === 'confirmed'
                      ? 'bg-emerald-600 text-white text-[10px] uppercase'
                      : 'bg-amber-600 text-white text-[10px] uppercase'
                  }
                >
                  Enrollment: {workflowState.confirmation_status}
                </Badge>
              )}
              <Badge
                className={
                  workflowState?.razorpay_payment_verified
                    ? 'bg-emerald-600 text-white text-[10px] uppercase'
                    : 'bg-amber-600 text-white text-[10px] uppercase'
                }
              >
                {workflowState?.razorpay_payment_verified
                  ? 'Cash Payment Approved'
                  : 'Awaiting Cash Payment Confirmation'}
              </Badge>
            </div>
          </div>

          {workflowState?.fee_config_error && !workflowState?.offer && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              <strong>Fee Configuration Pending:</strong> {workflowState.fee_config_error}
            </div>
          )}

          {q1Error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{q1Error}</span>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-white dark:bg-background border border-indigo-200 space-y-3">
            {!workflowState?.razorpay_payment_verified ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-muted/40 border">
                    <span className="block text-[10px] text-muted-foreground uppercase font-bold">
                      Student / Application
                    </span>
                    <span className="font-bold text-foreground">
                      {studentName} ({appNumber})
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40 border">
                    <span className="block text-[10px] text-muted-foreground uppercase font-bold">
                      Amount Payable at Finance Desk
                    </span>
                    <span className="font-black text-indigo-700 dark:text-indigo-300">
                      ₹
                      {Number(
                        workflowState?.finance_payment?.remaining_payable_amount ??
                          workflowState?.fee_breakdown?.final_q1_payable ??
                          0,
                      ).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200">
                    <span className="block text-[10px] text-amber-800 dark:text-amber-300 uppercase font-bold">
                      Payment Status
                    </span>
                    <span className="font-black text-amber-900 dark:text-amber-200">
                      PENDING — Pay Cash at School Counter
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 text-xs text-amber-900 dark:text-amber-200">
                  <strong>Instructions:</strong> Please pay the admission fee in cash at the school
                  Finance counter and quote application{' '}
                  <span className="font-mono font-bold">{appNumber}</span>. Once Admin confirms your
                  cash payment, your official receipt will be generated and Student Onboarding will
                  unlock automatically.
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-emerald-800 dark:text-emerald-300 space-y-0.5">
                    <div className="font-black flex flex-wrap items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {workflowState?.student_enrolled
                          ? `Cash Payment Approved & Student Enrolled (Admission No: ${workflowState?.student?.admission_no})`
                          : 'Cash Payment Approved — Payment Receipt Available'}
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Paid: ₹
                      {Number(
                        workflowState?.finance_payment?.total_paid_amount ||
                          workflowState?.fee_breakdown?.final_q1_payable ||
                          0,
                      ).toLocaleString('en-IN')}
                      {workflowState?.finance_payment?.latest_transaction?.transaction_date && (
                        <>
                          {' '}
                          • Date:{' '}
                          {new Date(
                            workflowState.finance_payment.latest_transaction.transaction_date,
                          ).toLocaleDateString('en-IN')}
                        </>
                      )}
                      {workflowState?.finance_payment?.latest_transaction
                        ?.gateway_transaction_id && (
                        <>
                          {' '}
                          • Ref:{' '}
                          <span className="font-mono">
                            {
                              workflowState.finance_payment.latest_transaction
                                .gateway_transaction_id
                            }
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  {workflowState?.finance_payment?.latest_transaction?.payment_transaction_id && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={loadingQ1Receipt}
                        onClick={() => handleViewQ1Receipt()}
                        className="text-xs font-bold border-emerald-300 bg-white dark:bg-background"
                      >
                        <Receipt className="w-3.5 h-3.5 mr-1" />
                        View Receipt
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={loadingQ1Receipt}
                        onClick={() => handleViewQ1Receipt(undefined, true)}
                        className="text-xs font-bold border-emerald-300 bg-white dark:bg-background"
                      >
                        <Download className="w-3.5 h-3.5 mr-1" />
                        Download PDF
                      </Button>
                    </div>
                  )}
                </div>

                {!workflowState?.student_enrolled && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-800 dark:text-indigo-200 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-lg px-3 py-2">
                    <span>
                      <strong>Next Step: Complete Student Onboarding</strong>
                    </span>
                    <a
                      href="#parent-onboarding-section"
                      className="font-bold text-indigo-700 dark:text-indigo-300 hover:underline inline-flex items-center gap-1"
                    >
                      {workflowState?.onboarding_status === 'submitted'
                        ? 'View Submission Status'
                        : 'Start Student Onboarding'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Onboarding Form & Final Enrollment (unlocked ONLY once Razorpay Q1 payment is verified) */}
      {activeApplicationId && workflowState?.razorpay_payment_verified && (
        <div id="parent-onboarding-section">
          <ParentOnboardingFormCard
            applicationId={activeApplicationId}
            onEnrollmentCompleted={() => {
              loadWorkflow();
              refetchApps();
            }}
          />
        </div>
      )}

      {/* Enrolled Student Bridge Banner */}
      {activeApplication?.status === 'enrolled' && (
        <div className="bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-indigo-500/10 border border-emerald-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black text-foreground">
                  Student Enrolled — School Term Fees Available
                </span>
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  Enrolled
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                This student is now actively enrolled. The statement below reflects the one-time
                admission processing fee. For recurring academic tuition, installments, and fee
                structures, please check the Parent Term Fees portal.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => navigate('/app/fees/my')}
            className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 shadow-sm"
          >
            <span>View School Term Fees</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Summary Cards */}
      {isFeeDataLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-5 rounded-2xl border-border/80 bg-card space-y-3">
              <div className="h-3 w-20 bg-muted rounded-md animate-pulse" />
              <div className="h-7 w-32 bg-muted rounded-md animate-pulse" />
              <div className="h-3 w-24 bg-muted rounded-md animate-pulse" />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="p-5 rounded-2xl border-border/80 bg-card space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Total Payable Fee
            </span>
            <p className="text-2xl font-black text-foreground">
              {currencySymbol} {totalFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </p>
            <p className="text-xs text-muted-foreground font-medium">Application & Evaluation</p>
          </Card>

          <Card className="p-5 rounded-2xl border-border/80 bg-card space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Payment Status
            </span>
            <div className="pt-1">{getStatusBadge()}</div>
            <p className="text-xs text-muted-foreground font-medium mt-1">
              {isPaid ? `Cleared on ${formattedDate}` : 'Pending gateway clearance'}
            </p>
          </Card>

          <Card className="p-5 rounded-2xl border-border/80 bg-card space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Official Receipt
            </span>
            <p className="text-sm font-bold font-mono text-foreground pt-1">
              {isPaid
                ? currentReceipt?.receipt_number ||
                  `REC-${activeApplicationId.slice(0, 8).toUpperCase()}`
                : 'Receipt Pending'}
            </p>
            <p className="text-xs text-muted-foreground font-medium">
              {isPaid ? 'Available for download' : 'Issued upon settlement'}
            </p>
          </Card>
        </div>
      )}

      {/* Transaction History Card */}
      <Card className="p-6 rounded-2xl border-border/80 bg-card shadow-sm space-y-6">
        <SectionHeader
          title="Payment Audit Trail & Receipts"
          description="Verified processing fee settlements and digital payment receipts."
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  refetchFee();
                  refetchReceipt();
                  refetchApps();
                }}
                className="text-xs text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Refresh</span>
              </button>
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                GATEWAY CERTIFIED
              </span>
            </div>
          }
        />

        <div className="space-y-3">
          {isFeeDataLoading ? (
            <div className="p-6 rounded-2xl border border-border/80 bg-muted/10 flex items-center justify-center space-x-2 text-xs text-muted-foreground">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Loading fee statement for {studentName}...</span>
            </div>
          ) : (
            <div className="p-5 rounded-2xl border border-border/80 bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all">
              <div className="flex items-center space-x-4 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center font-bold shrink-0 border ${
                    isPaid
                      ? 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                      : 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                  }`}
                >
                  <Receipt className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-extrabold text-foreground truncate">
                    Admission Registration & Processing Fee
                  </h4>
                  <p className="text-xs text-muted-foreground font-medium truncate mt-0.5">
                    Ref: <span className="font-mono">{txnRef}</span> • {paymentMode} •{' '}
                    {formattedDate}
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-4 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-3 sm:pt-0 border-border/60 shrink-0">
                <span className="text-sm font-extrabold text-foreground">
                  {currencySymbol} {totalFee.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
                {getStatusBadge()}
                {isPaid ? (
                  <Button
                    onClick={() => setShowReceiptModal(true)}
                    variant="outline"
                    size="sm"
                    className="h-9 px-3 rounded-xl border-border text-foreground font-bold text-xs flex items-center space-x-1.5 shadow-xs"
                    title="View / Print Digital Receipt"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Receipt</span>
                  </Button>
                ) : (
                  <Button
                    onClick={() => {
                      setPayError(null);
                      setShowPaymentModal(true);
                    }}
                    size="sm"
                    className="h-9 px-3.5 rounded-xl font-bold text-xs flex items-center space-x-1.5 shadow-xs"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Settle Fee</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Interactive Online Payment Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card text-foreground border border-border rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-border/60 pb-4">
              <div className="flex items-center space-x-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">Settle Admission Fee</h3>
                  <p className="text-[11px] text-muted-foreground">Secure Payment Gateway</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="w-8 h-8 rounded-full bg-muted/60 hover:bg-muted text-muted-foreground flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {payError && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{payError}</span>
              </div>
            )}

            <div className="p-4 bg-muted/30 rounded-2xl border border-border/50 space-y-2 text-xs">
              <div className="flex justify-between font-medium text-muted-foreground">
                <span>Student / Applicant</span>
                <span className="font-bold text-foreground">{studentName}</span>
              </div>
              <div className="flex justify-between font-medium text-muted-foreground">
                <span>Application Number</span>
                <span className="font-mono font-bold text-foreground">{appNumber}</span>
              </div>
              <div className="flex justify-between font-medium text-muted-foreground">
                <span>Grade Applied</span>
                <span className="font-bold text-foreground">{gradeApplied}</span>
              </div>
              <div className="border-t border-border/40 pt-2 flex justify-between font-medium text-muted-foreground">
                <span>Application Form Fee</span>
                <span>
                  {currencySymbol} {appFee.toFixed(2)}
                </span>
              </div>
              {processingFee > 0 && (
                <div className="flex justify-between font-medium text-muted-foreground">
                  <span>Processing & Verification</span>
                  <span>
                    {currencySymbol} {processingFee.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="border-t border-border/60 pt-2 flex justify-between font-black text-sm text-foreground">
                <span>Total Amount Due</span>
                <span className="text-indigo-600 dark:text-indigo-400">
                  {currencySymbol} {totalFee.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Payment Mode Selector */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                Select Payment Mode
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentModeSelected('upi')}
                  className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                    paymentModeSelected === 'upi'
                      ? 'border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-extrabold shadow-xs'
                      : 'border-border bg-card text-muted-foreground font-semibold hover:bg-muted/40'
                  }`}
                >
                  <p className="text-xs">UPI</p>
                  <p className="text-[9px] text-muted-foreground mt-0.5">GPay/PhonePe</p>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentModeSelected('card')}
                  className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                    paymentModeSelected === 'card'
                      ? 'border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-extrabold shadow-xs'
                      : 'border-border bg-card text-muted-foreground font-semibold hover:bg-muted/40'
                  }`}
                >
                  <p className="text-xs">Card</p>
                  <p className="text-[9px] text-muted-foreground mt-0.5">Debit/Credit</p>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentModeSelected('bank_transfer')}
                  className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                    paymentModeSelected === 'bank_transfer'
                      ? 'border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-extrabold shadow-xs'
                      : 'border-border bg-card text-muted-foreground font-semibold hover:bg-muted/40'
                  }`}
                >
                  <p className="text-xs">NetBanking</p>
                  <p className="text-[9px] text-muted-foreground mt-0.5">All Banks</p>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowPaymentModal(false)}
                disabled={isPaying}
                className="font-bold text-xs"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmPayment}
                disabled={isPaying}
                className="font-bold text-xs flex items-center space-x-1.5 shadow-md"
              >
                {isPaying ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Authorizing...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      Pay {currencySymbol} {totalFee.toFixed(2)}
                    </span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Digital Receipt Modal */}
      {showReceiptModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card text-foreground border border-border rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-border/60 pb-4">
              <div className="flex items-center space-x-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-foreground">Payment Receipt</h3>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    {currentReceipt?.receipt_number ||
                      `REC-${activeApplicationId.slice(0, 8).toUpperCase()}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                className="w-8 h-8 rounded-full bg-muted/60 hover:bg-muted text-muted-foreground flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-4 bg-muted/30 rounded-2xl border border-border/50">
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase block">
                    Student Name
                  </span>
                  <span className="font-bold text-foreground text-sm">{studentName}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase block">
                    Application No.
                  </span>
                  <span className="font-mono font-bold text-foreground text-sm">{appNumber}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase block">
                    Grade Applying
                  </span>
                  <span className="font-bold text-foreground">{gradeApplied}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase block">
                    Date & Time
                  </span>
                  <span className="font-medium text-foreground">{formattedDate}</span>
                </div>
              </div>

              <div className="space-y-2 border-t border-b border-border/60 py-3">
                <div className="flex justify-between text-muted-foreground font-medium">
                  <span>Application Form Fee</span>
                  <span>
                    {currencySymbol} {appFee.toFixed(2)}
                  </span>
                </div>
                {processingFee > 0 && (
                  <div className="flex justify-between text-muted-foreground font-medium">
                    <span>Processing & Verification</span>
                    <span>
                      {currencySymbol} {processingFee.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-foreground font-black text-sm pt-2 border-t border-border/40">
                  <span>Total Amount Paid</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {currencySymbol} {totalFee.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="space-y-1 text-muted-foreground">
                <p>
                  <span className="font-bold text-foreground">Payment Mode:</span> {paymentMode}
                </p>
                <p>
                  <span className="font-bold text-foreground">Transaction Ref:</span>{' '}
                  <span className="font-mono">{txnRef}</span>
                </p>
                <p>
                  <span className="font-bold text-foreground">Issued By:</span>{' '}
                  {currentReceipt?.org_name ||
                    currentFee?.org_name ||
                    'EduTrack International Admissions Desk'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowReceiptModal(false)}
                className="font-bold text-xs"
              >
                Close
              </Button>
              <Button
                size="sm"
                onClick={() => window.print()}
                className="font-bold text-xs flex items-center space-x-1.5 shadow-md"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Official Finance Q1 Tuition Receipt Modal */}
      {showQ1ReceiptModal && q1Receipt && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div ref={q1ReceiptPrintRef} className="space-y-4 p-2">
              <div className="flex items-start justify-between border-b border-border pb-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
                    {q1Receipt.org_name || 'EduLyfe School'} • Official Tuition Receipt
                  </span>
                  <h3 className="text-lg font-black text-foreground mt-0.5">
                    {q1Receipt.receipt_number || q1Receipt.receipt_no}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Issued:{' '}
                    {q1Receipt.receipt_date
                      ? new Date(q1Receipt.receipt_date).toLocaleString('en-IN')
                      : 'Verified'}
                  </p>
                </div>
                <Badge className="bg-emerald-600 text-white text-[10px]">
                  {q1Receipt.status || 'GENERATED'}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs bg-muted/40 p-4 rounded-2xl border border-border">
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                    Student
                  </span>
                  <span className="font-bold text-foreground">{q1Receipt.student_name}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                    Application / Admission No
                  </span>
                  <span className="font-mono font-bold text-foreground">
                    {q1Receipt.admission_no || q1Receipt.application_number || appNumber}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                    Grade &amp; Academic Year
                  </span>
                  <span className="font-semibold text-foreground">
                    {q1Receipt.grade_name} • {q1Receipt.academic_year_name}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                    Fee Structure / Term
                  </span>
                  <span className="font-semibold text-foreground">
                    {q1Receipt.fee_structure_name || q1Receipt.obligation_description} (
                    {q1Receipt.installment_term || 'Term 1'})
                  </span>
                </div>
                {q1Receipt.parent_name && (
                  <div className="col-span-2">
                    <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                      Parent / Payer
                    </span>
                    <span className="font-semibold text-foreground">
                      {q1Receipt.parent_name}
                      {q1Receipt.parent_email ? ` (${q1Receipt.parent_email})` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="border-t border-b border-dashed border-border py-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount Paid</span>
                  <span className="font-black text-base text-emerald-700">
                    ₹
                    {Number(q1Receipt.amount || 0).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>Payment Method</span>
                  <span className="uppercase font-semibold">
                    {q1Receipt.payment_method || 'Razorpay'}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>Gateway Payment Ref</span>
                  <span className="font-mono">
                    {q1Receipt.gateway_payment_id || q1Receipt.transaction_reference || 'N/A'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowQ1ReceiptModal(false)}
                className="text-xs font-bold"
              >
                Close
              </Button>
              <Button
                size="sm"
                onClick={() => handlePrintQ1Receipt()}
                className="text-xs font-bold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Download / Print PDF
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
}

export default ParentFeePaymentPage;
