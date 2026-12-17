import { performance } from 'perf_hooks';
import prisma from '../../../lib/prismaClient';
import { AdmissionDocumentRepository } from '../repositories/admission.document.repository';
import { AdmissionRepository } from '../repositories/admission.repository';
import {
  ApplicationNotFoundError,
  DocumentNotFoundError,
  ApplicationValidationError,
  ApplicationForbiddenError,
} from '../errors/admission.errors';
import { UploadDocumentDto } from '../dto/request/upload-document.dto';
import { VerifyDocumentDto } from '../dto/request/verify-document.dto';
import { AdmissionEvents, ApplicationEventType } from '../events/admission.events';
import { StorageService } from '../../../services/storage.service';
import { AdmissionMapper } from '../mappers/admission.mapper';
import { logger } from '../../../utils/logger';
import crypto from 'crypto';

export class AdmissionDocumentService {
  static async getDocumentTypes(orgId: string) {
    if (!orgId) {
      throw new ApplicationValidationError('Organization ID is required to fetch document types');
    }
    const types = await prisma.document_types.findMany({
      where: {
        org_id: orgId,
        is_active: true,
      },
      orderBy: { display_order: 'asc' },
    });
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return types.filter((dt) => !uuidRegex.test((dt.document_name || '').trim()));
  }

  static async getDocumentTypesForApplication(
    applicationId: string,
    userId?: string | null,
    isParentOnly?: boolean,
  ) {
    const app = await AdmissionRepository.findById(
      applicationId,
      undefined,
      isParentOnly ? userId || undefined : undefined,
    );
    if (!app) {
      throw new ApplicationNotFoundError(applicationId);
    }

    return AdmissionDocumentService.getDocumentTypes(app.org_id);
  }

  static async uploadDocument(
    applicationId: string,
    createdBy: string | null,
    dto: UploadDocumentDto,
    file?: Express.Multer.File,
    orgId?: string,
    isParentOnly?: boolean,
  ) {
    const tStart = performance.now();
    const app = await AdmissionRepository.findSubmissionContextById(
      applicationId,
      orgId,
      isParentOnly ? createdBy || undefined : undefined,
    );
    if (!app) {
      throw new ApplicationNotFoundError(applicationId);
    }
    const tLookupMs = Math.round(performance.now() - tStart);

    // Authoritative organization is strictly derived from the verified application record
    const authoritativeOrgId = app.org_id;
    const documentId = crypto.randomUUID();
    let storagePath = dto.file_path || '';

    const isUuid = (str?: string) =>
      !!str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

    const tDocTypeStart = performance.now();
    let targetDocTypeId = dto.document_type_id;
    const docCode =
      dto.document_code ||
      dto.document_type ||
      dto.document_type_code ||
      (targetDocTypeId && !isUuid(targetDocTypeId) ? targetDocTypeId : undefined);
    if (!isUuid(targetDocTypeId) && isUuid(docCode)) {
      targetDocTypeId = docCode;
    }

    let oldStoragePath: string | null = null;

    if (isUuid(targetDocTypeId)) {
      // Validate document_type and check existing document in parallel
      const [docTypeRecord, existingDoc] = await Promise.all([
        prisma.document_types.findFirst({
          where: {
            document_type_id: targetDocTypeId,
            org_id: authoritativeOrgId,
            is_active: true,
          },
          select: { document_type_id: true },
        }),
        prisma.admission_documents.findUnique({
          where: {
            application_id_document_type_id: {
              application_id: applicationId,
              document_type_id: targetDocTypeId!,
            },
          },
          select: { storage_path: true },
        }),
      ]);

      if (!docTypeRecord) {
        const existsElsewhere = await prisma.document_types.findUnique({
          where: { document_type_id: targetDocTypeId },
          select: { org_id: true, is_active: true },
        });

        if (existsElsewhere) {
          logger.warn(
            `[Security Alert] Cross-organization document upload rejected: Application ${applicationId} belongs to org ${authoritativeOrgId}, but document_type_id ${targetDocTypeId} belongs to org ${existsElsewhere.org_id}`,
          );
          throw new ApplicationForbiddenError(
            'Document type does not belong to the application organization or is inactive',
          );
        }

        throw new ApplicationValidationError(
          `Document type ${targetDocTypeId} not found or inactive for organization ${authoritativeOrgId}`,
        );
      }

      if (existingDoc) {
        oldStoragePath = existingDoc.storage_path;
      }
    } else if (docCode) {
      // Name/code lookup scoped strictly to authoritativeOrgId
      const docNameMap: Record<string, string> = {
        aadhaar_card: "Student's Aadhaar Card",
        doc_type_birth_cert: 'Birth Certificate',
        doc_type_photo: "Student's Photo",
        doc_type_report_card: 'Previous Academic Records',
        doc_type_address_proof: 'Proof of Residence',
        birth_certificate: 'Birth Certificate',
        passport_photo: "Student's Photo",
        academic_records: 'Previous Academic Records',
      };
      const documentName = docNameMap[docCode] || docCode;
      if (isUuid(documentName) || isUuid(docCode)) {
        throw new ApplicationValidationError(
          `Document type ${docCode} not found or inactive for organization ${authoritativeOrgId}`,
        );
      }

      let docTypeRecord = await prisma.document_types.findFirst({
        where: {
          org_id: authoritativeOrgId,
          is_active: true,
          OR: [
            { document_name: { equals: documentName, mode: 'insensitive' } },
            { document_name: { equals: docCode, mode: 'insensitive' } },
          ],
        },
      });

      if (!docTypeRecord) {
        docTypeRecord = await prisma.document_types.create({
          data: {
            org_id: authoritativeOrgId,
            document_name: documentName,
            description: `Document for ${documentName}`,
            is_mandatory: false,
            is_active: true,
          },
        });
      }

      targetDocTypeId = docTypeRecord.document_type_id;

      const existingDoc = await prisma.admission_documents.findUnique({
        where: {
          application_id_document_type_id: {
            application_id: applicationId,
            document_type_id: targetDocTypeId,
          },
        },
        select: { storage_path: true },
      });
      if (existingDoc) {
        oldStoragePath = existingDoc.storage_path;
      }
    } else {
      throw new ApplicationValidationError('Valid document_type_id or document_code is required');
    }

    const finalDocTypeId: string = targetDocTypeId!;
    const tDocTypeMs = Math.round(performance.now() - tDocTypeStart);

    // Handle binary file upload with strictly authoritative application.org_id in storage path
    const tStorageStart = performance.now();
    if (file) {
      const safeFileName = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_');
      storagePath = `${authoritativeOrgId}/${applicationId}/${documentId}/${safeFileName}`;

      try {
        await StorageService.uploadFile({
          path: storagePath,
          buffer: file.buffer,
          mimeType: file.mimetype,
        });
      } catch (err: any) {
        logger.error(`Binary upload to Supabase Storage failed for application ${applicationId}`, {
          error: err.message,
        });
        throw new ApplicationValidationError(`Failed to upload document binary: ${err.message}`);
      }
    }
    const tStorageMs = Math.round(performance.now() - tStorageStart);

    if (!storagePath) {
      throw new ApplicationValidationError('File binary or storage_path is required');
    }

    const tDbStart = performance.now();
    let doc: any;
    try {
      doc = await AdmissionDocumentRepository.create(applicationId, createdBy, {
        document_type_id: finalDocTypeId,
        storage_path: storagePath,
        original_file_name: file ? file.originalname : undefined,
        mime_type: file ? file.mimetype : undefined,
        file_size: file ? file.size : undefined,
      });
    } catch (dbErr: any) {
      // Compensating Storage Cleanup: If DB insert fails after storage upload, clean up new binary!
      if (file && storagePath) {
        void StorageService.deleteFile(storagePath).catch((cleanupErr: any) => {
          logger.warn(
            `Failed to clean up newly uploaded storage binary on DB failure: ${cleanupErr.message}`,
          );
        });
      }
      throw dbErr;
    }
    const tDbMs = Math.round(performance.now() - tDbStart);

    // Non-blocking compensating Storage Cleanup on replacement
    if (oldStoragePath && oldStoragePath !== storagePath) {
      void StorageService.deleteFile(oldStoragePath)
        .then(() => {
          logger.info(`Old storage file cleaned up on replacement: ${oldStoragePath}`);
        })
        .catch((cleanErr: any) => {
          logger.warn(
            `Failed to clean up old storage file ${oldStoragePath} on replacement: ${cleanErr.message}`,
          );
        });
    }

    logger.info(
      `Document uploaded successfully for application ${applicationId}: ${doc.document_id}`,
      {
        applicationId,
        orgId: authoritativeOrgId,
        documentId: doc.document_id,
        storagePath,
        createdBy,
        timingMs: {
          lookup: tLookupMs,
          docType: tDocTypeMs,
          storageUpload: tStorageMs,
          dbUpsert: tDbMs,
          total: Math.round(performance.now() - tStart),
        },
      },
    );

    await AdmissionEvents.publish(ApplicationEventType.DOCUMENT_UPLOADED, {
      applicationId,
      performedBy: createdBy,
      timestamp: new Date().toISOString(),
      metadata: { documentId: doc.document_id, verifyStatus: doc.verify_status },
    });

    return {
      ...doc,
      file_size:
        doc.file_size !== null && doc.file_size !== undefined ? Number(doc.file_size) : null,
    };
  }

  static async getDocumentsByApplication(
    applicationId: string,
    orgId?: string,
    parentUserId?: string,
  ) {
    const app = await AdmissionRepository.findById(applicationId, orgId, parentUserId);
    if (!app) {
      throw new ApplicationNotFoundError(applicationId);
    }

    const docs = await AdmissionDocumentRepository.findByApplicationId(applicationId);
    return docs.map((doc) => AdmissionMapper.toDocumentResponseDto(doc));
  }

  static async getSignedUrl(
    documentId: string,
    userId: string | null,
    orgId?: string,
    isParentOnly?: boolean,
  ) {
    const existing = await AdmissionDocumentRepository.findById(documentId);
    if (!existing) {
      throw new DocumentNotFoundError(documentId);
    }

    if (
      orgId &&
      existing.admissions_applications &&
      existing.admissions_applications.org_id !== orgId
    ) {
      throw new DocumentNotFoundError(documentId);
    }

    if (isParentOnly && userId) {
      let parentUserMatches =
        existing.admissions_applications?.leads?.parents?.user_id === userId ||
        existing.admissions_applications?.created_by === userId ||
        existing.admissions_applications?.leads?.created_by === userId;
      if (!parentUserMatches && existing.application_id) {
        const linkedParent = await prisma.student_parents.findFirst({
          where: {
            students: { application_id: existing.application_id },
            parents: { user_id: userId },
          },
          select: { student_id: true },
        });
        parentUserMatches = Boolean(linkedParent);
      }
      if (!parentUserMatches) {
        throw new DocumentNotFoundError(documentId);
      }
    }

    if (
      !existing.storage_path ||
      typeof existing.storage_path !== 'string' ||
      !existing.storage_path.trim()
    ) {
      throw new ApplicationValidationError(
        'Document record does not contain a valid storage reference',
      );
    }

    const result = await StorageService.getSignedUrl({
      path: existing.storage_path,
      expiresInSeconds: 3600,
    });

    const mappedDocument = AdmissionMapper.toDocumentResponseDto(existing);

    return {
      document_id: existing.document_id,
      application_id: existing.application_id,
      signed_url: result.signedUrl,
      expires_at: result.expiresAt,
      document: mappedDocument,
    };
  }

  static async verifyDocument(
    documentId: string,
    verifiedBy: string | null,
    dto: VerifyDocumentDto,
    orgId?: string,
    userContext?: any,
  ) {
    const userRoles = userContext?.roles || [];
    const userPermissions = userContext?.permissions || [];
    const isParent =
      userRoles.includes('PARENT') &&
      !userRoles.some((r: string) =>
        ['SUPERADMIN', 'ADMIN', 'ADMISSION_OFFICER', 'FRONT_OFFICE', 'STAFF'].includes(r),
      );
    const hasVerifyPermission =
      userRoles.includes('SUPERADMIN') ||
      userPermissions.includes('admission.review') ||
      userPermissions.includes('admission.leads.manage');

    if (isParent || !hasVerifyPermission) {
      throw new ApplicationForbiddenError(
        'You are not authorized to verify or alter document verification status',
      );
    }

    const existing = await AdmissionDocumentRepository.findById(documentId);
    if (!existing) {
      throw new DocumentNotFoundError(documentId);
    }

    if (
      orgId &&
      existing.admissions_applications &&
      existing.admissions_applications.org_id !== orgId
    ) {
      throw new DocumentNotFoundError(documentId);
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const safeVerifiedBy = verifiedBy && uuidRegex.test(verifiedBy) ? verifiedBy : null;

    const doc = await AdmissionDocumentRepository.verify(documentId, safeVerifiedBy, dto);

    logger.info(`Document ${documentId} verified as ${doc.verify_status}`, {
      documentId,
      applicationId: doc.application_id,
      verifiedBy: safeVerifiedBy,
    });

    void AdmissionEvents.publish(ApplicationEventType.DOCUMENT_VERIFIED, {
      applicationId: doc.application_id,
      orgId: existing.admissions_applications?.org_id,
      performedBy: safeVerifiedBy,
      timestamp: new Date().toISOString(),
      metadata: { documentId: doc.document_id, verifyStatus: doc.verify_status },
    }).catch(() => undefined);

    return AdmissionMapper.toDocumentResponseDto(doc);
  }

  static computeAggregateVerificationStatus(
    documentTypes: Array<{ document_type_id: string; is_mandatory: boolean }>,
    uploadedDocs: Array<{ document_type_id: string; verify_status: string }>,
  ): 'PENDING' | 'PARTIALLY VERIFIED' | 'VERIFIED' | 'REJECTED' | 'MISSING DOCUMENTS' {
    const byType = new Map<string, { verify_status: string }>();
    for (const doc of uploadedDocs) {
      if (!byType.has(doc.document_type_id)) {
        byType.set(doc.document_type_id, doc);
      }
    }

    const mandatoryTypes = documentTypes.filter((dt) => dt.is_mandatory);
    const hasMissingMandatory = mandatoryTypes.some((dt) => !byType.has(dt.document_type_id));
    if (hasMissingMandatory || uploadedDocs.length === 0) {
      return 'MISSING DOCUMENTS';
    }

    const hasRejectedMandatory = mandatoryTypes.some((dt) => {
      const st = byType.get(dt.document_type_id)?.verify_status;
      return st === 'rejected' || st === 'resubmission_requested';
    });
    if (hasRejectedMandatory) {
      return 'REJECTED';
    }

    const allMandatoryVerified =
      mandatoryTypes.length > 0 &&
      mandatoryTypes.every((dt) => byType.get(dt.document_type_id)?.verify_status === 'verified');
    if (allMandatoryVerified) {
      return 'VERIFIED';
    }

    const anyVerified = uploadedDocs.some((d) => d.verify_status === 'verified');
    if (anyVerified) {
      return 'PARTIALLY VERIFIED';
    }

    return 'PENDING';
  }

  static async bulkVerifyDocuments(
    verifiedBy: string | null,
    dto: {
      document_ids: string[];
      verify_status: 'verified' | 'rejected' | 'resubmission_requested';
      verification_remarks?: string | null;
      per_document_remarks?: Record<string, string>;
      application_id?: string | null;
    },
    orgId?: string,
    userContext?: any,
  ) {
    const userRoles = userContext?.roles || [];
    const userPermissions = userContext?.permissions || [];
    const isParent =
      userRoles.includes('PARENT') &&
      !userRoles.some((r: string) =>
        ['SUPERADMIN', 'ADMIN', 'ADMISSION_OFFICER', 'FRONT_OFFICE', 'STAFF'].includes(r),
      );
    const hasVerifyPermission =
      userRoles.includes('SUPERADMIN') ||
      userPermissions.includes('admission.review') ||
      userPermissions.includes('admission.leads.manage');

    if (isParent || !hasVerifyPermission) {
      throw new ApplicationForbiddenError(
        'You are not authorized to verify or alter document verification status',
      );
    }

    const uniqueIds = Array.from(new Set(dto.document_ids));
    if (uniqueIds.length === 0) {
      throw new ApplicationValidationError('Select at least one uploaded document');
    }

    const isRejecting =
      dto.verify_status === 'rejected' || dto.verify_status === 'resubmission_requested';

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const safeVerifiedBy = verifiedBy && uuidRegex.test(verifiedBy) ? verifiedBy : null;

    // 1. Pre-fetch and validate outside the interactive transaction to minimize lock/timeout duration
    const docs = await prisma.admission_documents.findMany({
      where: { document_id: { in: uniqueIds } },
      include: {
        document_types: true,
        admissions_applications: {
          include: {
            leads: { include: { parents: true } },
          },
        },
      },
    });

    if (docs.length !== uniqueIds.length) {
      const foundSet = new Set(docs.map((d) => d.document_id));
      const missing = uniqueIds.find((id) => !foundSet.has(id));
      throw new DocumentNotFoundError(missing || uniqueIds[0]);
    }

    for (const doc of docs) {
      if (orgId && doc.admissions_applications?.org_id !== orgId) {
        throw new DocumentNotFoundError(doc.document_id);
      }
      if (dto.application_id && doc.application_id !== dto.application_id) {
        throw new ApplicationValidationError(
          `Document ${doc.document_id} does not belong to the selected application.`,
        );
      }
      if (!doc.storage_path) {
        throw new ApplicationValidationError(
          `Document "${doc.document_types?.document_name || doc.document_id}" has no uploaded file.`,
        );
      }
      if (isRejecting) {
        const remark =
          dto.per_document_remarks?.[doc.document_id]?.trim() ||
          dto.verification_remarks?.trim() ||
          '';
        if (remark.length < 3) {
          throw new ApplicationValidationError(
            `A rejection/resubmission remark (min 3 characters) is required for "${doc.document_types?.document_name || doc.original_file_name || doc.document_id}".`,
          );
        }
      }
    }

    const eligibleDocs =
      dto.verify_status === 'verified' ? docs.filter((d) => d.verify_status !== 'verified') : docs;

    const now = new Date();
    const updatedDocs = await prisma.$transaction(
      async (tx) => {
        if (eligibleDocs.length === 0) return [];

        const hasPerDocRemarks = Boolean(
          dto.per_document_remarks && Object.keys(dto.per_document_remarks).length > 0,
        );
        const sharedRemark = dto.verification_remarks?.trim();

        // Fast single-roundtrip updateMany when all eligible documents share the same remark
        if (
          !hasPerDocRemarks &&
          (isRejecting || sharedRemark || eligibleDocs.every((d) => !d.verification_remarks))
        ) {
          const uniformRemark = isRejecting
            ? sharedRemark || 'Document rejected during bulk review'
            : sharedRemark || 'Verified during bulk document review';

          await tx.admission_documents.updateMany({
            where: { document_id: { in: eligibleDocs.map((d) => d.document_id) } },
            data: {
              verify_status: dto.verify_status,
              verification_remarks: uniformRemark,
              verified_by: safeVerifiedBy || undefined,
              verified_at: now,
              updated_at: now,
            },
          });

          return eligibleDocs.map((doc) => ({
            ...doc,
            verify_status: dto.verify_status,
            verification_remarks: uniformRemark,
            verified_by: safeVerifiedBy,
            verified_at: now,
            updated_at: now,
          }));
        }

        // Parallel updates when per-document remarks differ
        return Promise.all(
          eligibleDocs.map((doc) => {
            const remark = isRejecting
              ? dto.per_document_remarks?.[doc.document_id]?.trim() ||
                sharedRemark ||
                'Document rejected during bulk review'
              : sharedRemark || doc.verification_remarks || 'Verified during bulk document review';

            return tx.admission_documents.update({
              where: { document_id: doc.document_id },
              data: {
                verify_status: dto.verify_status,
                verification_remarks: remark,
                verified_by: safeVerifiedBy || undefined,
                verified_at: now,
                updated_at: now,
              },
              include: { document_types: true },
            });
          }),
        );
      },
      { maxWait: 10000, timeout: 20000 },
    );

    // 2. Compute aggregate status per affected application post-commit
    const appIds = Array.from(new Set(docs.map((d) => d.application_id)));
    const aggregateByApp: Record<string, string> = {};
    await Promise.all(
      appIds.map(async (appId) => {
        const sample = docs.find((d) => d.application_id === appId);
        const appOrgId = sample?.admissions_applications?.org_id || orgId;
        const [docTypes, appDocs] = await Promise.all([
          prisma.document_types.findMany({
            where: { org_id: appOrgId, is_active: true },
            select: { document_type_id: true, is_mandatory: true },
          }),
          prisma.admission_documents.findMany({
            where: { application_id: appId },
            select: { document_type_id: true, verify_status: true },
          }),
        ]);
        aggregateByApp[appId] = this.computeAggregateVerificationStatus(docTypes, appDocs);
      }),
    );

    const txResult = { docs, updatedDocs, aggregateByApp, appIds };

    // Post-commit audit events & parent notifications (non-blocking)
    for (const updated of txResult.updatedDocs) {
      await AdmissionEvents.publish(ApplicationEventType.DOCUMENT_VERIFIED, {
        applicationId: updated.application_id,
        orgId: orgId || undefined,
        performedBy: verifiedBy,
        timestamp: new Date().toISOString(),
        metadata: {
          documentId: updated.document_id,
          verifyStatus: updated.verify_status,
          bulk: true,
        },
      }).catch(() => undefined);
    }

    for (const appId of txResult.appIds) {
      const sample = txResult.docs.find((d) => d.application_id === appId);
      const recipientUserId =
        sample?.admissions_applications?.leads?.parents?.user_id ||
        sample?.admissions_applications?.created_by ||
        null;
      const appOrgId = sample?.admissions_applications?.org_id || orgId;
      if (recipientUserId && appOrgId && txResult.updatedDocs.length > 0) {
        const appUpdated = txResult.updatedDocs.filter((d) => d.application_id === appId);
        if (appUpdated.length > 0) {
          const names = appUpdated
            .map((d) => d.document_types?.document_name || d.original_file_name || 'Document')
            .join(', ');
          await prisma.notifications
            .create({
              data: {
                org_id: appOrgId,
                recipient_user_id: recipientUserId,
                category: 'ADMISSION',
                type: isRejecting ? 'ADMISSION_DOCUMENT_REJECTED' : 'ADMISSION_DOCUMENT_VERIFIED',
                title: isRejecting ? 'Document Action Required' : 'Admission Documents Verified',
                message: isRejecting
                  ? `${appUpdated.length} document(s) require attention (${names}).`
                  : `${appUpdated.length} document(s) verified (${names}).`,
                entity_type: 'admission_document',
                entity_id: appId,
                metadata: {
                  application_id: appId,
                  verify_status: dto.verify_status,
                  document_ids: appUpdated.map((d) => d.document_id),
                  aggregate_status: txResult.aggregateByApp[appId],
                } as any,
              },
            })
            .catch(() => undefined);
        }
      }
    }

    return {
      success: true,
      updated_count: txResult.updatedDocs.length,
      skipped_count: uniqueIds.length - txResult.updatedDocs.length,
      updated_documents: txResult.updatedDocs.map((d) => AdmissionMapper.toDocumentResponseDto(d)),
      aggregate_status_by_application: txResult.aggregateByApp,
    };
  }

  static async deleteDocument(
    documentId: string,
    userId: string | null,
    orgId?: string,
    isParentOnly?: boolean,
  ) {
    const existing = await AdmissionDocumentRepository.findById(documentId);
    if (!existing) {
      throw new DocumentNotFoundError(documentId);
    }

    if (
      orgId &&
      existing.admissions_applications &&
      existing.admissions_applications.org_id !== orgId
    ) {
      throw new DocumentNotFoundError(documentId);
    }

    if (isParentOnly && userId) {
      let parentUserMatches =
        existing.admissions_applications?.leads?.parents?.user_id === userId ||
        existing.admissions_applications?.created_by === userId ||
        existing.admissions_applications?.leads?.created_by === userId;
      if (!parentUserMatches && existing.application_id) {
        const linkedParent = await prisma.student_parents.findFirst({
          where: {
            students: { application_id: existing.application_id },
            parents: { user_id: userId },
          },
          select: { student_id: true },
        });
        parentUserMatches = Boolean(linkedParent);
      }
      if (!parentUserMatches) {
        throw new DocumentNotFoundError(documentId);
      }
    }

    if (existing.storage_path) {
      try {
        await StorageService.deleteFile(existing.storage_path);
      } catch (cleanErr: any) {
        logger.warn(
          `Failed to clean up storage binary ${existing.storage_path} on document deletion: ${cleanErr.message}`,
        );
      }
    }

    const deleted = await AdmissionDocumentRepository.delete(documentId);
    return AdmissionMapper.toDocumentResponseDto(deleted);
  }
}
