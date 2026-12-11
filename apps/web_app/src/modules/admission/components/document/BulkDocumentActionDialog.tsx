import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { CheckCircle2, Loader2, XCircle, AlertTriangle } from 'lucide-react';
import { useBulkVerifyAdmissionDocumentsMutation } from '@/shared/api/admission.api';
import { toast } from 'sonner';

export interface BulkDocumentItem {
  document_id: string;
  application_id?: string;
  document_name: string;
  original_file_name?: string | null;
  verify_status: string;
  student_name?: string;
}

interface BulkDocumentActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'verify' | 'reject';
  documents: BulkDocumentItem[];
  applicationId?: string;
  studentLabel?: string;
  onSuccess?: (result: any) => void;
}

export const BulkDocumentActionDialog: React.FC<BulkDocumentActionDialogProps> = ({
  open,
  onOpenChange,
  mode,
  documents,
  applicationId,
  studentLabel,
  onSuccess,
}) => {
  const [commonRemark, setCommonRemark] = useState('');
  const [perDocRemarks, setPerDocRemarks] = useState<Record<string, string>>({});
  const [bulkVerify, { isLoading }] = useBulkVerifyAdmissionDocumentsMutation();

  useEffect(() => {
    if (open) {
      setCommonRemark('');
      const initial: Record<string, string> = {};
      for (const d of documents) {
        initial[d.document_id] = '';
      }
      setPerDocRemarks(initial);
    }
  }, [open, documents]);

  const isReject = mode === 'reject';
  const allRejectRemarksValid =
    !isReject || documents.every((d) => (perDocRemarks[d.document_id] || '').trim().length >= 3);

  const handleApplyCommonRemark = () => {
    const trimmed = commonRemark.trim();
    if (!trimmed) return;
    const next: Record<string, string> = {};
    for (const d of documents) {
      next[d.document_id] = trimmed;
    }
    setPerDocRemarks(next);
  };

  const handleConfirm = async () => {
    if (documents.length === 0 || isLoading) return;
    if (isReject && !allRejectRemarksValid) {
      toast.error('Please enter a rejection remark (at least 3 characters) for each document.');
      return;
    }

    try {
      const result = await bulkVerify({
        document_ids: documents.map((d) => d.document_id),
        application_id: applicationId,
        verify_status: isReject ? 'rejected' : 'verified',
        verification_remarks: isReject
          ? undefined
          : commonRemark.trim() || 'Verified during bulk document review',
        per_document_remarks: isReject ? perDocRemarks : undefined,
      }).unwrap();

      const count = result?.updated_count ?? documents.length;
      toast.success(
        isReject
          ? `${count} document${count === 1 ? '' : 's'} rejected.`
          : `${count} document${count === 1 ? '' : 's'} verified successfully.`,
      );
      onSuccess?.(result);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(
        err?.data?.error ||
          err?.data?.message ||
          `Failed to ${isReject ? 'reject' : 'verify'} selected documents.`,
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={(val) => !isLoading && onOpenChange(val)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isReject
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                  : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
              }`}
            >
              {isReject ? <XCircle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                {isReject ? 'Reject Selected Documents' : 'Confirm Bulk Document Verification'}
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                {isReject
                  ? `Provide a rejection reason for each of the ${documents.length} selected document(s).`
                  : `Are you sure you want to verify all ${documents.length} selected document${documents.length === 1 ? '' : 's'}${studentLabel ? ` for ${studentLabel}` : ''}?`}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {isReject && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                A remark is required for each rejected document. Unselected documents will remain
                unchanged.
              </span>
            </div>
          )}

          {isReject ? (
            <div className="flex gap-2 items-center">
              <input
                type="text"
                placeholder="Optional: apply common remark to all selected..."
                value={commonRemark}
                onChange={(e) => setCommonRemark(e.target.value)}
                className="flex-1 h-8 text-xs border rounded-md px-2.5 bg-background"
                disabled={isLoading}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleApplyCommonRemark}
                disabled={isLoading || !commonRemark.trim()}
                className="h-8 text-xs"
              >
                Apply to All
              </Button>
            </div>
          ) : (
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Verification Remarks{' '}
                <span className="text-muted-foreground font-normal">(Optional)</span>
              </label>
              <Textarea
                placeholder="e.g. All originals verified and legible..."
                value={commonRemark}
                onChange={(e) => setCommonRemark(e.target.value)}
                rows={2}
                className="text-xs resize-none"
                disabled={isLoading}
              />
            </div>
          )}

          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
            {documents.map((doc) => (
              <div
                key={doc.document_id}
                className="p-2.5 rounded-lg border bg-muted/20 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-foreground block truncate">
                      {doc.document_name}
                    </span>
                    {doc.original_file_name && (
                      <span className="text-[11px] text-muted-foreground font-mono truncate block">
                        {doc.original_file_name}
                      </span>
                    )}
                  </div>
                  <Badge variant="outline" className="text-[10px] uppercase shrink-0">
                    {doc.verify_status}
                  </Badge>
                </div>
                {isReject && (
                  <input
                    type="text"
                    placeholder={`Rejection remark for ${doc.document_name} (min 3 chars) *`}
                    value={perDocRemarks[doc.document_id] || ''}
                    onChange={(e) =>
                      setPerDocRemarks((prev) => ({ ...prev, [doc.document_id]: e.target.value }))
                    }
                    className="w-full h-8 text-xs border rounded-md px-2.5 bg-background"
                    disabled={isLoading}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirm}
            disabled={isLoading || documents.length === 0 || (isReject && !allRejectRemarksValid)}
            className={`text-xs font-bold text-white gap-1.5 ${
              isReject ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {isReject ? 'Rejecting...' : 'Verifying...'}
              </>
            ) : isReject ? (
              <>
                <XCircle className="w-3.5 h-3.5" />
                Confirm Rejection ({documents.length})
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm Verification ({documents.length})
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
