import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { applicationsApi } from '../../../api/applications.api';
import { documentsApi } from '../../../api/documents.api';
import { feesApi } from '../../../api/fees.api';
import { QUERY_KEYS } from '../../../api/query-keys';
import { DraftStorage } from '../../../storage/draft-storage';
import { useAuthStore } from '../../../stores/auth.store';
import { AdmissionApplication, PaymentMode } from '../../../types/admission.types';
import { FullWizardState } from '../schemas/wizard.schemas';

export interface SubmitWizardParams {
  wizardState: FullWizardState;
  onProgressUpdate?: (stepDescription: string) => void;
}

export function useSubmitApplication() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id || 'anonymous_parent';
  const inFlightRef = useRef(false);
  const submissionKeyRef = useRef(`mob-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const uploadedDocsRef = useRef<Set<string>>(new Set());

  return useMutation<AdmissionApplication, Error, SubmitWizardParams>({
    mutationFn: async ({ wizardState, onProgressUpdate }) => {
      if (inFlightRef.current) {
        throw new Error('Application submission is already in progress.');
      }
      inFlightRef.current = true;
      try {
        onProgressUpdate?.('Creating application record...');

        // 1. Create or resolve application draft
        let appId = wizardState.createdAppId;
        let appData: AdmissionApplication | null = null;

        if (!appId) {
          const createPayload = {
            org_id: wizardState.academics.school_id || user?.school_id || 'org_main',
            academic_year_id: wizardState.academics.academic_year_id || 'ay_current',
            academic_year_grade_id: wizardState.academics.academic_year_grade_id || undefined,
            student_first_name: wizardState.student.student_first_name.trim(),
            student_last_name: wizardState.student.student_last_name.trim(),
            date_of_birth: wizardState.student.date_of_birth,
            gender: wizardState.student.gender,
            parent_name: wizardState.parent.parent_name.trim(),
            parent_email: wizardState.parent.parent_email.trim(),
            parent_phone: wizardState.parent.parent_phone.trim(),
            contact_relationship: wizardState.parent.contact_relationship,
            previous_school_name: wizardState.academics.previous_school_name?.trim() || undefined,
            previous_grade: wizardState.academics.previous_grade?.trim() || undefined,
            previous_percentage: undefined,
            status: 'documents_pending' as any,
          };

          appData = await applicationsApi.create(
            createPayload,
            `mob-create-${submissionKeyRef.current}`,
          );
          appId = appData.application_id || (appData as any).id;
        }

        if (!appId) {
          throw new Error('Could not resolve application ID for submission.');
        }

        // 2. Upload Document Files concurrently (bounded concurrency of 3), skipping already-uploaded files
        const docEntries = Object.entries(wizardState.documents).filter(
          ([docTypeId]) => !uploadedDocsRef.current.has(docTypeId),
        );
        const failedDocs: string[] = [];

        if (docEntries.length > 0) {
          let nextIdx = 0;
          let completed = 0;
          const concurrency = Math.min(3, docEntries.length);
          onProgressUpdate?.(`Uploading documents (0 of ${docEntries.length})...`);

          const worker = async () => {
            while (nextIdx < docEntries.length) {
              const idx = nextIdx++;
              const [docTypeId, fileObj] = docEntries[idx];
              try {
                await documentsApi.upload({
                  applicationId: appId!,
                  documentTypeId: docTypeId,
                  idempotencyKey: `mob-doc-${submissionKeyRef.current}-${docTypeId}`,
                  file: {
                    uri: fileObj.uri,
                    name: fileObj.name,
                    type: fileObj.type,
                    rawFile: (fileObj as any).rawFile,
                    size: fileObj.size,
                  },
                });
                uploadedDocsRef.current.add(docTypeId);
              } catch (uploadErr) {
                failedDocs.push(fileObj.name || docTypeId);
              } finally {
                completed += 1;
                onProgressUpdate?.(`Uploading documents (${completed} of ${docEntries.length})...`);
              }
            }
          };

          await Promise.all(Array.from({ length: concurrency }, () => worker()));
        }

        // If document upload failed, keep documents_pending and return error
        if (failedDocs.length > 0) {
          throw new Error(
            `Application created (${appId.slice(0, 8)}), but file upload failed for ${failedDocs.join(', ')}. Please retry upload.`,
          );
        }

        // 3. Finalize Status to 'submitted'
        onProgressUpdate?.('Finalizing submission...');
        const updatedApp = await applicationsApi.updateStatus(
          appId,
          { status: 'submitted' },
          `mob-submit-${submissionKeyRef.current}`,
        );

        // 4. Record fee payment asynchronously post-commit (non-blocking)
        void feesApi
          .recordPayment(appId, {
            payment_mode: (wizardState.declaration.payment_mode as PaymentMode) || 'upi',
            transaction_reference: `MOB-${Date.now()}`,
            remarks: 'Admission processing fee settled on mobile application submission',
          })
          .catch(() => undefined);

        // 5. Clear Local Draft upon successful submission
        await DraftStorage.clearDraft(userId, appId);
        await DraftStorage.clearDraft(userId, 'new_wizard_draft');

        return updatedApp;
      } finally {
        inFlightRef.current = false;
      }
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.applications.all });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.applications.mine() });
      const id = data.application_id || (data as any).id;
      if (id) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.applications.detail(id) });
      }
    },
  });
}
