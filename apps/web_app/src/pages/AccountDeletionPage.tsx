import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldAlert,
  UserCheck,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileWarning,
  Users,
  LogIn,
  XCircle,
  Loader2,
  History,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AccountDeletionStatus,
  useCancelAccountDeletionRequestMutation,
  useCreateAccountDeletionRequestMutation,
  useGetMyAccountDeletionOverviewQuery,
} from '@/api/accountDeletion.api';

const DELETION_REASONS = [
  'Student has graduated or transferred out',
  'No longer associated with this institution',
  'Duplicate or unused portal account',
  'Privacy preference',
  'Other',
];

function statusBadgeClass(status: AccountDeletionStatus): string {
  switch (status) {
    case 'PENDING':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-200';
    case 'UNDER_REVIEW':
      return 'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/40 dark:text-blue-200';
    case 'APPROVED':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-200';
    case 'COMPLETED':
      return 'bg-slate-200 text-slate-900 border-slate-400 dark:bg-slate-800 dark:text-slate-200';
    case 'REJECTED':
      return 'bg-red-100 text-red-900 border-red-300 dark:bg-red-950/40 dark:text-red-200';
    case 'CANCELLED':
      return 'bg-muted text-muted-foreground border-border';
  }
}

export const AccountDeletionPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();

  const [selectedReason, setSelectedReason] = useState<string>('');
  const [customReason, setCustomReason] = useState<string>('');
  const [acknowledgedConsequences, setAcknowledgedConsequences] = useState<boolean>(false);
  const [confirmationText, setConfirmationText] = useState<string>('');
  const [confirmDialogOpen, setConfirmDialogOpen] = useState<boolean>(false);

  const {
    data: overview,
    isLoading,
    isError,
    refetch,
  } = useGetMyAccountDeletionOverviewQuery(undefined, {
    skip: !isAuthenticated,
  });

  const [createRequest, { isLoading: isSubmitting }] = useCreateAccountDeletionRequestMutation();
  const [cancelRequest, { isLoading: isCancelling }] = useCancelAccountDeletionRequestMutation();

  const activeRequest = overview?.requests?.find((r) =>
    ['PENDING', 'UNDER_REVIEW', 'APPROVED'].includes(r.status),
  );

  const combinedReason =
    selectedReason === 'Other'
      ? customReason.trim()
      : [selectedReason, customReason.trim()].filter(Boolean).join(' — ');

  const canOpenConfirm =
    acknowledgedConsequences &&
    confirmationText.trim().toUpperCase() === 'DELETE' &&
    !activeRequest;

  const handleSubmitDeletion = async () => {
    try {
      const res = await createRequest({
        reason: combinedReason || undefined,
        confirmDeletion: true,
        confirmationText: confirmationText.trim(),
      }).unwrap();

      setConfirmDialogOpen(false);
      setAcknowledgedConsequences(false);
      setConfirmationText('');
      setSelectedReason('');
      setCustomReason('');

      if (res.idempotentReused) {
        toast.info(`Existing active request ${res.data.reference} is already on file.`);
      } else {
        toast.success(`Account deletion request ${res.data.reference} submitted for review.`);
      }
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to submit deletion request.');
    }
  };

  const handleCancelRequest = async (id: string, reference: string) => {
    try {
      await cancelRequest({
        id,
        note: 'Cancelled by account holder via Account Deletion portal.',
      }).unwrap();
      toast.success(`Request ${reference} has been cancelled.`);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Unable to cancel deletion request.');
    }
  };

  return (
    <div className="bg-background text-foreground min-h-screen">
      {/* Header Banner */}
      <section className="bg-[#042A2B] text-white border-b border-white/10 py-12 sm:py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-950/80 border border-[#E7B76A]/30 text-[#E7B76A] text-xs font-bold uppercase tracking-wider">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>EduLyfe Account Lifecycle &amp; Data Governance</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            Account Deletion Request
          </h1>
          <p className="text-sm sm:text-base text-emerald-100/85 max-w-3xl leading-relaxed">
            Request deactivation and deletion of your EduLyfe portal account. All requests undergo
            identity verification, dependency inspection, and administrative retention review to
            protect linked student and statutory institutional records.
          </p>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* How the Process Works + Retention Safeguards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6 rounded-2xl border-border bg-card space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#063F40] dark:text-[#E7B76A]" />
              <h2 className="text-base font-extrabold text-foreground">
                How Account Deletion Works
              </h2>
            </div>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm text-muted-foreground">
              <li>Sign in to verify ownership of your EduLyfe account.</li>
              <li>
                Review your account roles, linked family/student profiles, and retention rules.
              </li>
              <li>Submit an explicit deletion request with an optional reason.</li>
              <li>
                Receive a persistent tracking reference (e.g.,{' '}
                <code className="font-mono">DEL-XXXXXXXX</code>).
              </li>
              <li>
                An authorized institution administrator reviews dependencies and retention
                obligations before approving and completing account deactivation.
              </li>
            </ol>
          </Card>

          <Card className="p-6 rounded-2xl border-amber-500/35 bg-amber-50/50 dark:bg-amber-950/15 space-y-4">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <FileWarning className="w-4 h-4 shrink-0" />
              <h2 className="text-base font-extrabold">
                Important Data Retention &amp; Family Safeguards
              </h2>
            </div>
            <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm text-foreground/85">
              <li>
                <strong>No Immediate Destructive Purge:</strong> Submitting a request does not
                immediately delete records.
              </li>
              <li>
                <strong>Statutory &amp; Institutional Records Preserved:</strong> Academic
                transcripts, attendance registers, exam results, fee ledgers, payment receipts, and
                statutory audit trails are retained per institutional/legal policy.
              </li>
              <li>
                <strong>Linked Parent &amp; Student Protection:</strong> Deleting a parent or
                student login never cascade-deletes unrelated family accounts or enrolled student
                dossiers.
              </li>
              <li>
                <strong>Institution Accounts Protected:</strong> Organization and campus accounts
                cannot be deleted via an individual user deletion request.
              </li>
            </ul>
          </Card>
        </div>

        {/* Unauthenticated Gate */}
        {!isAuthenticated ? (
          <Card className="p-8 rounded-2xl border-border bg-card text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#063F40]/10 dark:bg-[#E7B76A]/15 text-[#063F40] dark:text-[#E7B76A] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-extrabold text-foreground">
              Sign In Required to Verify Account Ownership
            </h2>
            <p className="text-sm text-muted-foreground max-w-xl mx-auto">
              To protect against unauthorized deletion requests, you must sign in with the EduLyfe
              account you wish to delete. After signing in, you will return directly to this page.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                type="button"
                onClick={() =>
                  navigate('/login', { state: { from: { pathname: '/account-deletion' } } })
                }
                className="bg-[#063F40] hover:bg-[#042A2B] text-white rounded-xl px-6 gap-2 font-bold"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In to Continue</span>
              </Button>
              <Link to="/privacy-policy">
                <Button type="button" variant="outline" className="rounded-xl font-bold">
                  Read Privacy Policy
                </Button>
              </Link>
            </div>
          </Card>
        ) : isLoading ? (
          <Card className="p-10 rounded-2xl border-border bg-card flex items-center justify-center gap-3 text-sm text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Inspecting account dependencies and request status...</span>
          </Card>
        ) : isError || !overview ? (
          <Card className="p-8 rounded-2xl border-destructive/40 bg-card space-y-3 text-center">
            <AlertTriangle className="w-6 h-6 text-destructive mx-auto" />
            <h2 className="text-base font-bold text-foreground">
              Unable to Load Account Deletion Details
            </h2>
            <p className="text-xs text-muted-foreground">
              Please verify your session is active or retry loading your account details.
            </p>
            <div>
              <Button
                type="button"
                variant="outline"
                onClick={() => refetch()}
                className="rounded-xl"
              >
                Retry
              </Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-8">
            {/* Authenticated Account Summary & Dependencies */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card className="lg:col-span-5 p-6 rounded-2xl border-border bg-card space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#063F40] dark:text-[#E7B76A]" />
                    <h2 className="text-base font-extrabold text-foreground">
                      Verified Account Details
                    </h2>
                  </div>
                  <Badge variant="secondary" className="uppercase text-[10px] font-bold">
                    {overview.account.accountStatus}
                  </Badge>
                </div>

                <dl className="space-y-2.5 text-xs sm:text-sm">
                  <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                    <dt className="text-muted-foreground">Account Holder</dt>
                    <dd className="font-bold text-foreground text-right">
                      {overview.account.fullName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                    <dt className="text-muted-foreground">Email</dt>
                    <dd className="font-semibold text-foreground text-right break-all">
                      {overview.account.email || user?.email}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                    <dt className="text-muted-foreground">Phone</dt>
                    <dd className="font-semibold text-foreground text-right">
                      {overview.account.phone || 'Not provided'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-border/60 pb-2">
                    <dt className="text-muted-foreground">Institution</dt>
                    <dd className="font-semibold text-foreground text-right">
                      {overview.account.organizationName}
                    </dd>
                  </div>
                  <div className="flex justify-between items-start gap-4">
                    <dt className="text-muted-foreground">Assigned Roles</dt>
                    <dd className="flex flex-wrap justify-end gap-1">
                      {(overview.account.roles.length > 0
                        ? overview.account.roles
                        : user?.roles || ['USER']
                      ).map((role) => (
                        <Badge key={role} variant="outline" className="text-[10px] font-bold">
                          {role}
                        </Badge>
                      ))}
                    </dd>
                  </div>
                </dl>
              </Card>

              <Card className="lg:col-span-7 p-6 rounded-2xl border-border bg-card space-y-4">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#063F40] dark:text-[#E7B76A]" />
                  <h2 className="text-base font-extrabold text-foreground">
                    Linked Accounts &amp; Retention Assessment
                  </h2>
                </div>

                {overview.account.linkedStudents.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Linked Student Profiles ({overview.account.linkedStudents.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {overview.account.linkedStudents.map((st) => (
                        <div
                          key={st.studentId}
                          className="p-3 rounded-xl bg-muted/50 border border-border text-xs space-y-0.5"
                        >
                          <div className="font-bold text-foreground">{st.name}</div>
                          <div className="text-muted-foreground">
                            Adm No: {st.admissionNo} • {st.relationship}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Safeguards &amp; Retained Records
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5 text-xs text-muted-foreground">
                    {overview.account.safeguardNotices.map((notice, idx) => (
                      <li key={idx}>{notice}</li>
                    ))}
                    {overview.account.retentionObligations.map((item, idx) => (
                      <li key={`ret-${idx}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              </Card>
            </div>

            {/* Request Submission Form (Hidden/Locked when an active request exists) */}
            {activeRequest ? (
              <Card className="p-6 rounded-2xl border-blue-500/40 bg-blue-50/50 dark:bg-blue-950/20 space-y-2">
                <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 font-extrabold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Active Deletion Request On File: {activeRequest.reference} (
                    {activeRequest.status})
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  You already have an active account deletion request. You can track its status or
                  cancel it below while it is still pending or under review.
                </p>
              </Card>
            ) : (
              <Card className="p-6 rounded-2xl border-border bg-card space-y-5">
                <div className="space-y-1">
                  <h2 className="text-lg font-extrabold text-foreground">
                    Submit Account Deletion Request
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Once submitted, an administrator will review your request and linked records.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label
                      htmlFor="deletion-reason-select"
                      className="text-xs font-bold text-foreground block"
                    >
                      Reason for Deletion (Optional)
                    </label>
                    <Select value={selectedReason} onValueChange={setSelectedReason}>
                      <SelectTrigger id="deletion-reason-select" className="rounded-xl">
                        <SelectValue placeholder="Select a reason (optional)" />
                      </SelectTrigger>
                      <SelectContent>
                        {DELETION_REASONS.map((reason) => (
                          <SelectItem key={reason} value={reason}>
                            {reason}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="deletion-confirm-text"
                      className="text-xs font-bold text-foreground block"
                    >
                      Type <span className="font-mono text-destructive">DELETE</span> to confirm
                    </label>
                    <Input
                      id="deletion-confirm-text"
                      value={confirmationText}
                      onChange={(e) => setConfirmationText(e.target.value)}
                      placeholder="Type DELETE"
                      className="rounded-xl"
                      autoComplete="off"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="deletion-custom-notes"
                    className="text-xs font-bold text-foreground block"
                  >
                    Additional Details (Optional)
                  </label>
                  <textarea
                    id="deletion-custom-notes"
                    rows={3}
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder="Provide any context for the administrator reviewing your request..."
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>

                <label className="flex items-start gap-3 p-4 rounded-xl bg-muted/50 border border-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acknowledgedConsequences}
                    onChange={(e) => setAcknowledgedConsequences(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border cursor-pointer"
                  />
                  <span className="text-xs text-foreground leading-relaxed">
                    I confirm that I am requesting deletion/deactivation of my EduLyfe portal
                    account (<strong>{overview.account.email}</strong>). I understand that
                    institutional academic, attendance, examination, and financial audit records
                    will be retained as required by applicable retention policies, and that my
                    request will be reviewed by an authorized administrator.
                  </span>
                </label>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={!canOpenConfirm || isSubmitting}
                    onClick={() => setConfirmDialogOpen(true)}
                    className="rounded-xl gap-2 font-bold px-6"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Request Account Deletion</span>
                  </Button>
                </div>
              </Card>
            )}

            {/* Request History & Status */}
            <Card className="p-6 rounded-2xl border-border bg-card space-y-4">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#063F40] dark:text-[#E7B76A]" />
                <h2 className="text-base font-extrabold text-foreground">
                  Your Deletion Requests ({overview.requests.length})
                </h2>
              </div>

              {overview.requests.length === 0 ? (
                <p className="text-xs sm:text-sm text-muted-foreground py-4">
                  No account deletion requests have been submitted for this account.
                </p>
              ) : (
                <div className="space-y-4">
                  {overview.requests.map((req) => (
                    <div
                      key={req.id}
                      className="p-4 rounded-xl border border-border bg-muted/30 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-sm font-extrabold text-foreground">
                            {req.reference}
                          </span>
                          <Badge
                            className={`border text-[10px] font-bold ${statusBadgeClass(req.status)}`}
                          >
                            {req.status}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">
                            Requested {new Date(req.requestedAt).toLocaleString()}
                          </span>
                          {['PENDING', 'UNDER_REVIEW'].includes(req.status) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isCancelling}
                              onClick={() => handleCancelRequest(req.id, req.reference)}
                              className="rounded-xl text-xs gap-1.5"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Cancel Request</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {req.reason && (
                        <p className="text-xs text-foreground/85">
                          <strong>Reason:</strong> {req.reason}
                        </p>
                      )}
                      {req.rejectionReason && (
                        <p className="text-xs text-destructive">
                          <strong>Rejection Reason:</strong> {req.rejectionReason}
                        </p>
                      )}

                      {req.auditTrail.length > 0 && (
                        <div className="pt-2 border-t border-border/60 space-y-1.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Audit History
                          </p>
                          {req.auditTrail.map((entry) => (
                            <div
                              key={entry.id}
                              className="text-xs text-muted-foreground flex flex-wrap justify-between gap-2"
                            >
                              <span>
                                <strong className="text-foreground">{entry.workflowStatus}</strong>
                                {entry.note ? ` — ${entry.note}` : ''}
                              </span>
                              <span>{new Date(entry.actionAt).toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* Confirmation Dialog */}
      <Dialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" />
              <span>Confirm Account Deletion Request</span>
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm leading-relaxed pt-1">
              You are submitting an auditable deletion request for{' '}
              <strong>{overview?.account.email}</strong>. An administrator will review linked
              records and retention policies before deactivating your login access.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDialogOpen(false)}
              className="rounded-xl"
            >
              Keep Account
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={handleSubmitDeletion}
              className="rounded-xl gap-2 font-bold"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirm &amp; Submit Request</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AccountDeletionPage;
