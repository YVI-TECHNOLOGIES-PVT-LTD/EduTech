import { z } from 'zod';
import { document_verify_status } from '@prisma/client';

export const verifyDocumentSchema = z.object({
  verify_status: z.nativeEnum(document_verify_status),
  verification_remarks: z.string().optional().nullable(),
});

export type VerifyDocumentDto = z.infer<typeof verifyDocumentSchema>;

export const bulkVerifyDocumentsSchema = z.object({
  document_ids: z.array(z.string().uuid()).min(1, 'Select at least one uploaded document').max(100),
  verify_status: z.enum([
    document_verify_status.verified,
    document_verify_status.rejected,
    document_verify_status.resubmission_requested,
  ]),
  verification_remarks: z.string().optional().nullable(),
  per_document_remarks: z.record(z.string().uuid(), z.string()).optional(),
  application_id: z.string().uuid().optional().nullable(),
});

export type BulkVerifyDocumentsDto = z.infer<typeof bulkVerifyDocumentsSchema>;
