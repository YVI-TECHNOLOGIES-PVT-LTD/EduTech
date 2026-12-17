import React, { useState } from 'react';
import {
  ShieldAlert,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  UserCheck,
  Users,
  History,
  Loader2,
  Eye,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageContainer, PageHeader } from '@/components/layout/PageLayout';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AccountDeletionRequestDto,
  AccountDeletionStatus,
  useCompleteAdminAccountDeletionRequestMutation,
  useListAdminAccountDeletionRequestsQuery,
  useReviewAdminAccountDeletionRequestMutation,
} from '@/api/accountDeletion.api';

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'UNDER_REVIEW', label: 'Under Review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

function badgeClass(status: AccountDeletionStatus): string {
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

export const AccountDeletionRequestsPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedRequest, setSelectedRequest] = useState<AccountDeletionRequestDto | null>(null);
  const [adminNotes, setAdminNotes] = useState<string>('');
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [rejectMode, setRejectMode] = useState<boolean>(false);

  const {
    data: requests = [],
    isLoading,
    isFetching,
  } = useListAdminAccountDeletionRequestsQuery({
    status: statusFilter,
    search: searchTerm.trim() || undefined,
  });

  const [reviewRequest, { isLoading: isReviewing }] =
    useReviewAdminAccountDeletionRequestMutation();
  const [completeRequest, { isLoading: isCompleting }] =
    useCompleteAdminAccountDeletionRequestMutation();

  const openInspector = (req: AccountDeletionRequestDto) => {
    setSelectedRequest(req);
    setAdminNotes(req.adminNotes || '');
    setRejectionReason(req.rejectionReason || '');
    setRejectMode(false);
  };

  const handleReview = async (decision: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED') => {
    if (!selectedRequest) return;
    if (decision === 'REJECTED' && !rejectionReason.trim()) {
      toast.error('Please enter a rejection reason.');
      return;
    }
    try {
      const updated = await reviewRequest({
        id: selectedRequest.id,
        decision,
        rejectionReason: decision === 'REJECTED' ? rejectionReason.trim() : undefined,
        adminNotes: adminNotes.trim() || undefined,
      }).unwrap();
      setSelectedRequest(updated);
      setRejectMode(false);
      toast.success(`Request ${updated.reference} updated to ${updated.status}.`);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to update request.');
    }
  };

  const handleComplete = async () => {
    if (!selectedRequest) return;
    try {
      const updated = await completeRequest({
        id: selectedRequest.id,
        adminNotes: adminNotes.trim() || undefined,
      }).unwrap();
      setSelectedRequest(updated);
      toast.success(`Request ${updated.reference} completed and account login deactivated.`);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to complete request.');
    }
  };

  return (
    <PageContainer data-testid="admin-account-deletion-page">
      <PageHeader
        title="Account Deletion Requests"
        description="Inspect account dependencies, verify retention safeguards, and process user account deletion requests."
        badge={
          <Badge variant="secondary" className="text-[10px] font-bold uppercase tracking-wider">
            Privacy &amp; Governance
          </Badge>
        }
      />

      <div className="space-y-6">
        {/* Filters */}
        <Card className="p-4 rounded-2xl border-border bg-card flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by reference (DEL-...), name, email, or phone..."
              className="pl-9 rounded-xl"
            />
          </div>
          <div className="flex items-center gap-3">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48 rounded-xl">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isFetching && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
          </div>
        </Card>

        {/* Requests Table / List */}
        {isLoading ? (
          <Card className="p-10 rounded-2xl border-border bg-card flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading account deletion requests...</span>
          </Card>
        ) : requests.length === 0 ? (
          <Card className="p-10 rounded-2xl border-border bg-card text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-muted-foreground mx-auto" />
            <p className="text-sm font-bold text-foreground">No deletion requests found</p>
            <p className="text-xs text-muted-foreground">
              Requests submitted from the Account Deletion page will appear here for review.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {requests.map((req) => (
              <Card
                key={req.id}
                className="p-5 rounded-2xl border-border bg-card flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-foreground">
                      {req.reference}
                    </span>
                    <Badge className={`border text-[10px] font-bold ${badgeClass(req.status)}`}>
                      {req.status}
                    </Badge>
                    {req.requesterRoles.map((role) => (
                      <Badge key={role} variant="outline" className="text-[10px]">
                        {role}
                      </Badge>
                    ))}
                  </div>
                  <div className="text-sm font-bold text-foreground">
                    {req.requesterName}{' '}
                    <span className="font-normal text-muted-foreground">
                      ({req.requesterEmail})
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground flex flex-wrap gap-3">
                    <span>Requested: {new Date(req.requestedAt).toLocaleString()}</span>
                    {req.dependencies && (
                      <span>Linked Students: {req.dependencies.linkedStudents.length}</span>
                    )}
                    {req.reason && <span>Reason: {req.reason}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openInspector(req)}
                    className="rounded-xl gap-1.5 text-xs font-bold"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Inspect &amp; Review</span>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Inspector & Review Dialog */}
      <Dialog
        open={Boolean(selectedRequest)}
        onOpenChange={(open) => !open && setSelectedRequest(null)}
      >
        <DialogContent className="max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
          {selectedRequest && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2.5">
                  <span className="font-mono">{selectedRequest.reference}</span>
                  <Badge
                    className={`border text-[10px] font-bold ${badgeClass(selectedRequest.status)}`}
                  >
                    {selectedRequest.status}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Requested on {new Date(selectedRequest.requestedAt).toLocaleString()} by{' '}
                  {selectedRequest.requesterName} ({selectedRequest.requesterEmail})
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2 text-xs">
                {/* Requester & Dependencies */}
                <Card className="p-4 rounded-xl bg-muted/40 border-border space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-foreground">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Account &amp; Dependency Inspection</span>
                  </div>
                  <p>
                    <strong>Roles:</strong> {selectedRequest.requesterRoles.join(', ') || 'USER'}
                  </p>
                  {selectedRequest.reason && (
                    <p>
                      <strong>User Reason:</strong> {selectedRequest.reason}
                    </p>
                  )}
                  {selectedRequest.dependencies && (
                    <>
                      <div className="flex items-center gap-1.5 font-bold text-foreground pt-1">
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          Linked Students ({selectedRequest.dependencies.linkedStudents.length})
                        </span>
                      </div>
                      {selectedRequest.dependencies.linkedStudents.length > 0 ? (
                        <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                          {selectedRequest.dependencies.linkedStudents.map((st) => (
                            <li key={st.studentId}>
                              {st.name} (Adm: {st.admissionNo}, {st.relationship})
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-muted-foreground">No linked student profiles.</p>
                      )}
                      <div className="pt-1 space-y-1">
                        <p className="font-bold text-foreground">Retention Safeguards:</p>
                        <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                          {selectedRequest.dependencies.safeguardNotices.map((n, i) => (
                            <li key={i}>{n}</li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                </Card>

                {/* Admin Notes / Rejection */}
                {!['COMPLETED', 'CANCELLED', 'REJECTED'].includes(selectedRequest.status) && (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="font-bold text-foreground block">
                        Administrator Review Notes
                      </label>
                      <textarea
                        rows={2}
                        value={adminNotes}
                        onChange={(e) => setAdminNotes(e.target.value)}
                        placeholder="Record retention check findings or approval notes..."
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs"
                      />
                    </div>

                    {rejectMode && (
                      <div className="space-y-1">
                        <label className="font-bold text-destructive block">
                          Rejection Reason (Required)
                        </label>
                        <textarea
                          rows={2}
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                          placeholder="Explain why this deletion request cannot be approved..."
                          className="w-full rounded-xl border border-destructive/50 bg-background px-3 py-2 text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Audit Trail */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-foreground">
                    <History className="w-3.5 h-3.5" />
                    <span>Audit Trail</span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {selectedRequest.auditTrail.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-2.5 rounded-lg bg-muted/40 border border-border/60 flex justify-between gap-2"
                      >
                        <div>
                          <span className="font-bold text-foreground">{entry.workflowStatus}</span>
                          {entry.actorName ? ` by ${entry.actorName}` : ''}
                          {entry.note ? ` — ${entry.note}` : ''}
                        </div>
                        <span className="text-muted-foreground shrink-0">
                          {new Date(entry.actionAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <DialogFooter className="flex flex-wrap gap-2">
                {selectedRequest.status === 'PENDING' && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isReviewing}
                    onClick={() => handleReview('UNDER_REVIEW')}
                    className="rounded-xl gap-1.5 text-xs"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Mark Under Review</span>
                  </Button>
                )}

                {['PENDING', 'UNDER_REVIEW'].includes(selectedRequest.status) && !rejectMode && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isReviewing}
                      onClick={() => setRejectMode(true)}
                      className="rounded-xl gap-1.5 text-xs text-destructive border-destructive/40"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </Button>
                    <Button
                      type="button"
                      disabled={isReviewing}
                      onClick={() => handleReview('APPROVED')}
                      className="rounded-xl gap-1.5 text-xs bg-[#063F40] hover:bg-[#042A2B] text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve Request</span>
                    </Button>
                  </>
                )}

                {rejectMode && (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={isReviewing}
                    onClick={() => handleReview('REJECTED')}
                    className="rounded-xl gap-1.5 text-xs"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Confirm Rejection</span>
                  </Button>
                )}

                {selectedRequest.status === 'APPROVED' && (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={isCompleting}
                    onClick={handleComplete}
                    className="rounded-xl gap-1.5 text-xs font-bold"
                  >
                    {isCompleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Complete &amp; Deactivate Login</span>
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
};

export default AccountDeletionRequestsPage;
