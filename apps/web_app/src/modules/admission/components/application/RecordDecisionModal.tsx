import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  useMakeDecisionMutation,
  useGetApplicationFeeStructuresQuery,
  useGetApplicationByIdQuery,
  ApplicationItem,
  AdmissionDecisionStatus,
  DecisionResponseDto,
} from '@/shared/api/admission.api';
import {
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
  Loader2,
  Calendar,
  Percent,
  Hash,
} from 'lucide-react';

interface RecordDecisionModalProps {
  isOpen: boolean;
  onClose: () => void;
  application: ApplicationItem | null;
  initialDecision?: DecisionResponseDto | null;
  onSuccess?: (decision: DecisionResponseDto) => void;
}

export const RecordDecisionModal: React.FC<RecordDecisionModalProps> = ({
  isOpen,
  onClose,
  application,
  initialDecision,
  onSuccess,
}) => {
  const [decisionStatus, setDecisionStatus] = useState<AdmissionDecisionStatus>('approved');
  const [decisionDate, setDecisionDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [reason, setReason] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [offerExpiryDate, setOfferExpiryDate] = useState<string>('');
  const [waitlistPosition, setWaitlistPosition] = useState<string>('');
  const [scholarshipPercentage, setScholarshipPercentage] = useState<string>('');
  const [scholarshipStatus, setScholarshipStatus] = useState<
    'approved' | 'recommended' | 'rejected'
  >('approved');
  const [selectedFeeStructureId, setSelectedFeeStructureId] = useState<string>('');
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const appId = application?.application_id || application?.id || '';
  const { data: liveApp } = useGetApplicationByIdQuery(appId, {
    skip: !isOpen || !appId,
    refetchOnMountOrArgChange: true,
  });
  const docSummary = (liveApp as any)?.documents_summary || (application as any)?.documents_summary;
  const docTotal = Number(
    docSummary?.total ??
      (liveApp as any)?.documents?.length ??
      (application as any)?.documents?.length ??
      0,
  );
  const docVerified = Number(docSummary?.verified ?? 0);
  const docPending = Number(docSummary?.pending ?? 0);
  const docRejected = Number(docSummary?.rejected ?? 0);

  const {
    data: feeOptions,
    isFetching: loadingFeeOptions,
    isError: isFeeOptionsError,
    error: feeOptionsError,
    refetch: refetchFeeOptions,
  } = useGetApplicationFeeStructuresQuery(appId, {
    skip: !isOpen || !appId || decisionStatus !== 'approved',
    refetchOnMountOrArgChange: true,
  });

  const [makeDecision, { isLoading }] = useMakeDecisionMutation();

  useEffect(() => {
    if (isOpen) {
      if (initialDecision) {
        const validStatuses = ['approved', 'waitlisted', 'rejected', 'withdrawn'];
        const rawStatus = initialDecision.decision_status;
        setDecisionStatus(
          rawStatus && validStatuses.includes(rawStatus)
            ? (rawStatus as AdmissionDecisionStatus)
            : 'approved',
        );
        setDecisionDate(
          initialDecision.decision_date
            ? new Date(initialDecision.decision_date).toISOString().split('T')[0]
            : new Date().toISOString().split('T')[0],
        );
        setReason(initialDecision.reason || '');
        setRemarks(initialDecision.remarks || '');
        setOfferExpiryDate(
          initialDecision.offer_expiry_date
            ? new Date(initialDecision.offer_expiry_date).toISOString().split('T')[0]
            : '',
        );
        setWaitlistPosition(
          initialDecision.waitlist_position !== null &&
            initialDecision.waitlist_position !== undefined
            ? String(initialDecision.waitlist_position)
            : '',
        );
        setScholarshipPercentage(
          initialDecision.scholarship_percentage !== null &&
            initialDecision.scholarship_percentage !== undefined
            ? String(initialDecision.scholarship_percentage)
            : '',
        );
      } else {
        setDecisionStatus('approved');
        setDecisionDate(new Date().toISOString().split('T')[0]);
        setReason('');
        setRemarks('');
        // Default offer expiry 14 days out
        const defaultExpiry = new Date();
        defaultExpiry.setDate(defaultExpiry.getDate() + 14);
        setOfferExpiryDate(defaultExpiry.toISOString().split('T')[0]);
        setWaitlistPosition('');
        setScholarshipPercentage('');
      }
      setErrorMsg(null);
      setSelectedFeeStructureId('');
      setSelectedPlanId('');
    }
  }, [isOpen, initialDecision, application]);

  useEffect(() => {
    if (!feeOptions) return;
    const allStructures =
      feeOptions.all_published_fee_structures && feeOptions.all_published_fee_structures.length > 0
        ? feeOptions.all_published_fee_structures
        : feeOptions.fee_structures || [];
    const plans = feeOptions.installment_plans || [];
    // Never auto-assign/auto-select a fee structure; keep explicit Admin selection unless still valid
    setSelectedFeeStructureId((prev) =>
      prev && allStructures.some((s) => s.fee_structure_id === prev) ? prev : '',
    );
    setSelectedPlanId((prev) =>
      prev && plans.some((p) => p.installment_plan_id === prev)
        ? prev
        : plans[0]?.installment_plan_id || '',
    );
  }, [feeOptions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!application) return;

    setErrorMsg(null);

    const appId = application.application_id || application.id;
    if (!appId) {
      setErrorMsg('Invalid application identifier.');
      return;
    }

    // Client-side pre-validations
    if (decisionStatus === 'waitlisted' && waitlistPosition) {
      const pos = parseInt(waitlistPosition, 10);
      if (isNaN(pos) || pos < 1) {
        setErrorMsg('Waitlist position must be a positive number.');
        return;
      }
    }

    if (scholarshipPercentage) {
      const pct = parseFloat(scholarshipPercentage);
      if (isNaN(pct) || pct < 0 || pct > 100) {
        setErrorMsg('Scholarship percentage must be between 0 and 100.');
        return;
      }
    }

    try {
      const payload: any = {
        applicationId: appId,
        decision_status: decisionStatus,
        decision_date: decisionDate ? new Date(decisionDate).toISOString() : undefined,
        reason: reason.trim() || undefined,
        remarks: remarks.trim() || undefined,
      };

      if (decisionStatus === 'approved') {
        const availableStructures =
          feeOptions?.all_published_fee_structures &&
          feeOptions.all_published_fee_structures.length > 0
            ? feeOptions.all_published_fee_structures
            : feeOptions?.fee_structures || [];
        if (availableStructures.length > 0 && !selectedFeeStructureId) {
          setErrorMsg('Please select a published Finance Fee Structure before approving.');
          return;
        }
        if (offerExpiryDate) {
          payload.offer_expiry_date = new Date(offerExpiryDate).toISOString();
        }
        if (scholarshipPercentage) {
          payload.scholarship_percentage = parseFloat(scholarshipPercentage);
          payload.scholarship_status = scholarshipStatus;
        }
        if (selectedFeeStructureId) {
          payload.fee_structure_id = selectedFeeStructureId;
        }
        if (selectedPlanId) {
          payload.installment_plan_id = selectedPlanId;
        }
      } else if (decisionStatus === 'waitlisted') {
        if (waitlistPosition) {
          payload.waitlist_position = parseInt(waitlistPosition, 10);
        }
      }

      const result = await makeDecision(payload).unwrap();
      onSuccess?.(result);
      if ((result as any)?.workflow_warning) {
        setErrorMsg(
          `Decision saved, but fee/offer setup reported: ${(result as any).workflow_warning}`,
        );
        return;
      }
      onClose();
    } catch (err: any) {
      console.error('[RecordDecision Error]:', err);
      const backendMsg = err?.data?.error || err?.data?.message;
      const fallbackMsg =
        err?.status === 'TIMEOUT_ERROR'
          ? 'Decision approval is still finishing on the server. Please refresh the queue before retrying.'
          : err?.mapped?.message ||
            err?.error ||
            err?.message ||
            'Failed to record admission decision.';
      setErrorMsg(backendMsg || fallbackMsg);
    }
  };

  if (!application) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[540px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            {initialDecision ? 'Update Admission Decision' : 'Record Admission Decision'}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Render an authoritative committee decision for application{' '}
            <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
              {application.application_number}
            </span>{' '}
            ({application.student_name || application.lead?.student_name || 'Applicant'})
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 dark:bg-red-950/50 dark:border-red-800 rounded-lg flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div>{errorMsg}</div>
            </div>
          )}

          {/* Decision Status Selection */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Decision Status <span className="text-red-500">*</span>
            </Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDecisionStatus('approved')}
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-left text-xs font-semibold transition-all ${
                  decisionStatus === 'approved'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <div>
                  <div>Approve</div>
                  <div className="text-[10px] font-normal text-slate-400">Offer admission</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDecisionStatus('waitlisted')}
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-left text-xs font-semibold transition-all ${
                  decisionStatus === 'waitlisted'
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 ring-2 ring-amber-500/20'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <div>
                  <div>Waitlist</div>
                  <div className="text-[10px] font-normal text-slate-400">Hold on waitlist</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDecisionStatus('rejected')}
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-left text-xs font-semibold transition-all ${
                  decisionStatus === 'rejected'
                    ? 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200 ring-2 ring-rose-500/20'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <XCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                <div>
                  <div>Reject</div>
                  <div className="text-[10px] font-normal text-slate-400">Decline admission</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDecisionStatus('withdrawn')}
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-left text-xs font-semibold transition-all ${
                  decisionStatus === 'withdrawn'
                    ? 'border-slate-500 bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 ring-2 ring-slate-500/20'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <AlertTriangle className="w-4 h-4 text-slate-500 flex-shrink-0" />
                <div>
                  <div>Withdraw</div>
                  <div className="text-[10px] font-normal text-slate-400">Applicant withdrew</div>
                </div>
              </button>
            </div>
          </div>

          {/* Decision Date */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Decision Date
            </Label>
            <Input
              type="date"
              value={decisionDate}
              onChange={(e) => setDecisionDate(e.target.value)}
              className="text-xs h-9"
            />
          </div>

          {/* Conditional: Approved fields (Academic + Finance Fee Structure + Scholarship + Q1 Preview) */}
          {decisionStatus === 'approved' && (
            <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900 rounded-lg space-y-3">
              {docSummary !== undefined && (
                <div
                  className={`p-2.5 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                    docTotal > 0 && docPending === 0 && docRejected === 0
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 text-emerald-800 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  <span>
                    <strong>Documents Gate:</strong> Uploaded {docTotal} • Verified {docVerified} •
                    Pending {docPending}
                    {docRejected > 0 ? ` • Rejected ${docRejected}` : ''}
                  </span>
                  {(docTotal === 0 || docPending > 0 || docRejected > 0) && (
                    <a
                      href={`/app/admissions/documents?search=${encodeURIComponent(
                        application.application_number || '',
                      )}`}
                      className="font-bold underline text-indigo-700 dark:text-indigo-300"
                    >
                      Verify Documents →
                    </a>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    Offer Expiry Date
                  </Label>
                  <Input
                    type="date"
                    value={offerExpiryDate}
                    onChange={(e) => setOfferExpiryDate(e.target.value)}
                    className="text-xs h-9 bg-white dark:bg-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                    <Percent className="w-3.5 h-3.5 text-emerald-600" />
                    Scholarship % &amp; Status
                  </Label>
                  <div className="flex gap-1.5">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      placeholder="e.g. 15"
                      value={scholarshipPercentage}
                      onChange={(e) => setScholarshipPercentage(e.target.value)}
                      className="text-xs h-9 bg-white dark:bg-slate-900"
                    />
                    <select
                      value={scholarshipStatus}
                      onChange={(e) => setScholarshipStatus(e.target.value as any)}
                      className="text-xs h-9 border rounded-md px-2 bg-white dark:bg-slate-900"
                    >
                      <option value="approved">Approved</option>
                      <option value="recommended">Pending</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Finance Fee Structure Selection */}
              <div className="space-y-1.5 pt-1 border-t border-emerald-200/60">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Finance Fee Structure (Published for{' '}
                  {feeOptions?.grade_name ||
                    application.grade_name ||
                    (application as any).grade ||
                    'Grade'}
                  )
                </Label>
                {loadingFeeOptions ? (
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Loading published Finance fee structures...
                  </p>
                ) : isFeeOptionsError ? (
                  <div className="p-2.5 rounded bg-red-50 dark:bg-red-950/30 border border-red-200 text-[11px] text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {(feeOptionsError as any)?.data?.error ||
                        (feeOptionsError as any)?.data?.message ||
                        'Failed to fetch published Finance fee structures.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => refetchFeeOptions()}
                      className="font-bold underline text-red-800 dark:text-red-200"
                    >
                      Retry
                    </button>
                  </div>
                ) : feeOptions &&
                  ((feeOptions.all_published_fee_structures?.length || 0) > 0 ||
                    feeOptions.fee_structures.length > 0) ? (
                  <div className="space-y-2">
                    {feeOptions.diagnostic_hint && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 rounded px-2 py-1">
                        {feeOptions.diagnostic_hint}
                      </p>
                    )}
                    {(() => {
                      const allStructures =
                        feeOptions.all_published_fee_structures &&
                        feeOptions.all_published_fee_structures.length > 0
                          ? feeOptions.all_published_fee_structures
                          : feeOptions.fee_structures;
                      const exactStructures = allStructures.filter(
                        (fs) => fs.is_exact_match !== false,
                      );
                      const otherStructures = allStructures.filter(
                        (fs) => fs.is_exact_match === false,
                      );
                      const renderOption = (fs: any) => {
                        const annual = (fs.components || []).reduce(
                          (s: number, c: any) => s + (c.is_mandatory ? Number(c.amount || 0) : 0),
                          0,
                        );
                        const meta = [fs.grade_name, fs.academic_year_name]
                          .filter(Boolean)
                          .join(' • ');
                        return (
                          <option key={fs.fee_structure_id} value={fs.fee_structure_id}>
                            {fs.name}
                            {meta ? ` (${meta})` : ''} — Annual ₹{annual.toLocaleString('en-IN')}
                          </option>
                        );
                      };
                      return (
                        <select
                          value={selectedFeeStructureId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSelectedFeeStructureId(nextId);
                            const chosen = allStructures.find((f) => f.fee_structure_id === nextId);
                            if (chosen?.academic_year_id && feeOptions.installment_plans?.length) {
                              const matchingPlan = feeOptions.installment_plans.find(
                                (p) => p.academic_year_id === chosen.academic_year_id,
                              );
                              if (matchingPlan) {
                                setSelectedPlanId(matchingPlan.installment_plan_id);
                              }
                            }
                          }}
                          className="w-full text-xs h-9 border rounded-md px-2.5 bg-white dark:bg-slate-900"
                        >
                          <option value="">-- Select Published Fee Structure --</option>
                          {exactStructures.length > 0 && (
                            <optgroup
                              label={`Matching ${feeOptions.grade_name || 'Grade'} (${feeOptions.academic_year_name || 'Academic Year'})`}
                            >
                              {exactStructures.map(renderOption)}
                            </optgroup>
                          )}
                          {otherStructures.length > 0 && (
                            <optgroup label="All Published Finance Fee Structures">
                              {otherStructures.map(renderOption)}
                            </optgroup>
                          )}
                        </select>
                      );
                    })()}
                    {(() => {
                      const allStructures =
                        feeOptions.all_published_fee_structures &&
                        feeOptions.all_published_fee_structures.length > 0
                          ? feeOptions.all_published_fee_structures
                          : feeOptions.fee_structures;
                      const chosenFs = allStructures.find(
                        (f: any) => f.fee_structure_id === selectedFeeStructureId,
                      );
                      if (!chosenFs) {
                        return (
                          <p className="text-[11px] text-slate-500">
                            Select a published Finance fee structure above to preview First-Quarter
                            payable and assign it on approval.
                          </p>
                        );
                      }
                      const annual = (chosenFs.components || []).reduce(
                        (s: number, c: any) => s + (c.is_mandatory ? Number(c.amount || 0) : 0),
                        0,
                      );
                      const chosenPlan = feeOptions.installment_plans?.find(
                        (p: any) => p.installment_plan_id === selectedPlanId,
                      );
                      const q1Pct = chosenPlan?.terms?.[0]?.percentage ?? 25;
                      const grossQ1 = Math.round(((annual * q1Pct) / 100) * 100) / 100;
                      const pct =
                        scholarshipStatus === 'approved' && scholarshipPercentage
                          ? parseFloat(scholarshipPercentage) || 0
                          : 0;
                      const disc = Math.round(((grossQ1 * pct) / 100) * 100) / 100;
                      const finalQ1 = Math.max(0, grossQ1 - disc);
                      return (
                        <div className="p-2 rounded bg-white dark:bg-slate-900 border text-[11px] flex flex-wrap gap-3">
                          <span>
                            Q1 ({q1Pct}%): <strong>₹{grossQ1.toLocaleString('en-IN')}</strong>
                          </span>
                          <span>
                            Approved Discount:{' '}
                            <strong className="text-emerald-600">
                              -₹{disc.toLocaleString('en-IN')}
                            </strong>
                          </span>
                          <span>
                            Final Q1 Payable:{' '}
                            <strong className="text-indigo-600">
                              ₹{finalQ1.toLocaleString('en-IN')}
                            </strong>
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="p-2.5 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-[11px] text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {feeOptions?.diagnostic_hint ||
                        `No published Fee Structure found for ${feeOptions?.grade_name || application.grade_name || (application as any).grade || 'this Grade'}${feeOptions?.academic_year_name ? ` (${feeOptions.academic_year_name})` : ''}.`}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => refetchFeeOptions()}
                        className="font-semibold underline text-amber-900 dark:text-amber-200"
                      >
                        Refresh
                      </button>
                      <a
                        href="/app/finance/structures"
                        className="font-bold underline text-indigo-700 dark:text-indigo-300"
                      >
                        Configure in Finance Setup →
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Conditional: Waitlisted fields */}
          {decisionStatus === 'waitlisted' && (
            <div className="p-3 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900 rounded-lg">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                  <Hash className="w-3.5 h-3.5 text-amber-600" />
                  Waitlist Position
                </Label>
                <Input
                  type="number"
                  min="1"
                  placeholder="e.g. 3"
                  value={waitlistPosition}
                  onChange={(e) => setWaitlistPosition(e.target.value)}
                  className="text-xs h-9 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          )}

          {/* Reason */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Reason {decisionStatus === 'rejected' && <span className="text-red-500">*</span>}
            </Label>
            <Input
              placeholder={
                decisionStatus === 'approved'
                  ? 'e.g. Academic Excellence & Assessment Merit'
                  : decisionStatus === 'rejected'
                    ? 'e.g. Age criteria not met / Incomplete prerequisite'
                    : 'e.g. High enrollment volume in selected grade'
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="text-xs h-9"
            />
          </div>

          {/* Remarks */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Remarks / Internal Notes
            </Label>
            <Textarea
              placeholder="Enter official decision notes or committee remarks..."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="text-xs min-h-[70px]"
            />
          </div>

          <DialogFooter className="pt-2 gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isLoading}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isLoading}
              className={`text-xs font-semibold gap-1.5 ${
                decisionStatus === 'approved'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : decisionStatus === 'rejected'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : decisionStatus === 'waitlisted'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'bg-slate-800 hover:bg-slate-900 text-white'
              }`}
            >
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {initialDecision ? 'Save Decision Changes' : 'Confirm & Record Decision'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
