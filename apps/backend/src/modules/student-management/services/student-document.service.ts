import prisma from '../../../lib/prismaClient';
import { AdmissionDocumentService } from '../../admission-management/services/admission.document.service';
import { StorageService } from '../../../services/storage.service';
import { StudentNotFoundError, StudentValidationError } from '../errors/student.errors';
import { z } from 'zod';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);
const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const createDocumentTypeSchema = z.object({
  document_name: z
    .string({ required_error: 'Document name is required' })
    .trim()
    .min(2, 'Document name must be at least 2 characters')
    .max(100, 'Document name must not exceed 100 characters'),
  description: z.string().trim().max(500).optional().nullable(),
  is_mandatory: z.boolean().optional().default(false),
  is_active: z.boolean().optional().default(true),
  display_order: z.coerce.number().int().min(0).max(1000).optional().nullable(),
});

export const updateDocumentTypeSchema = createDocumentTypeSchema.partial();

export const verifyStudentDocumentSchema = z
  .object({
    verify_status: z.enum(['verified', 'rejected']),
    verification_remarks: z.string().trim().max(1000).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (
      val.verify_status === 'rejected' &&
      (!val.verification_remarks || val.verification_remarks.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['verification_remarks'],
        message: 'Verification remarks are required when rejecting a document (min 3 characters)',
      });
    }
  });

function mapStatusLabel(verifyStatus?: string | null): string {
  switch (verifyStatus) {
    case 'verified':
      return 'Verified';
    case 'rejected':
      return 'Rejected';
    case 'pending':
      return 'Pending Verification';
    default:
      return 'Not Uploaded';
  }
}

export class StudentDocumentService {
  static validateUploadedFile(file?: Express.Multer.File) {
    if (!file) {
      throw new StudentValidationError('A document file is required');
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      throw new StudentValidationError(
        `Unsupported file type '${file.mimetype}'. Allowed types: PDF, JPG, PNG, WEBP`,
      );
    }
    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new StudentValidationError(
        `File size exceeds maximum allowed limit of ${Math.round(MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024))} MB`,
      );
    }
  }

  static async getStudentDocumentsSummary(orgId: string, studentId: string, applicationId: string) {
    const [docTypes, uploadedDocs] = await Promise.all([
      prisma.document_types.findMany({
        where: { org_id: orgId, is_active: true },
        orderBy: [{ display_order: 'asc' }, { document_name: 'asc' }],
      }),
      prisma.admission_documents.findMany({
        where: { application_id: applicationId },
        include: {
          document_types: true,
          users_admission_documents_verified_byTousers: {
            select: { first_name: true, last_name: true, email: true },
          },
        },
        orderBy: { uploaded_at: 'desc' },
      }),
    ]);

    const uuidNameRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const realTypeIds = new Set(
      docTypes
        .filter((dt) => !uuidNameRegex.test((dt.document_name || '').trim()))
        .map((dt) => dt.document_type_id.toLowerCase()),
    );

    // Map corrupted UUID-named document_types back to their real document_type_id
    const aliasToRealTypeId = new Map<string, string>();
    for (const dt of docTypes) {
      const trimmedName = (dt.document_name || '').trim().toLowerCase();
      if (uuidNameRegex.test(trimmedName) && realTypeIds.has(trimmedName)) {
        aliasToRealTypeId.set(dt.document_type_id, trimmedName);
      }
    }

    // Deduplicate configured document_types by document_type_id and normalized document_name
    const seenNames = new Set<string>();
    const cleanDocTypes = docTypes.filter((dt) => {
      const trimmed = (dt.document_name || '').trim();
      if (!trimmed || uuidNameRegex.test(trimmed)) return false;
      const norm = trimmed.toLowerCase();
      if (seenNames.has(norm)) return false;
      seenNames.add(norm);
      return true;
    });

    const docByTypeId = new Map<string, any>();
    for (const d of uploadedDocs) {
      const canonicalTypeId = aliasToRealTypeId.get(d.document_type_id) || d.document_type_id;
      if (!docByTypeId.has(canonicalTypeId)) {
        docByTypeId.set(canonicalTypeId, d);
      }
    }

    const items = cleanDocTypes.map((dt) => {
      const doc = docByTypeId.get(dt.document_type_id) || null;
      const verifier = doc?.users_admission_documents_verified_byTousers;
      return {
        document_type_id: dt.document_type_id,
        document_name: dt.document_name,
        description: dt.description || null,
        is_mandatory: Boolean(dt.is_mandatory),
        display_order: dt.display_order ?? null,
        document_id: doc?.document_id || null,
        verify_status: doc?.verify_status || 'not_uploaded',
        status_label: mapStatusLabel(doc?.verify_status || null),
        verification_remarks: doc?.verification_remarks || null,
        original_file_name: doc?.original_file_name || null,
        mime_type: doc?.mime_type || null,
        file_size:
          doc?.file_size !== null && doc?.file_size !== undefined ? Number(doc.file_size) : null,
        uploaded_at: doc?.uploaded_at ? new Date(doc.uploaded_at).toISOString() : null,
        verified_at: doc?.verified_at ? new Date(doc.verified_at).toISOString() : null,
        verified_by_name: verifier
          ? [verifier.first_name, verifier.last_name].filter(Boolean).join(' ') || verifier.email
          : null,
      };
    });

    const mandatoryItems = items.filter((i) => i.is_mandatory);
    const optionalItems = items.filter((i) => !i.is_mandatory);

    return {
      student_id: studentId,
      application_id: applicationId,
      completion: {
        total_required: mandatoryItems.length,
        uploaded_required: mandatoryItems.filter((i) => i.document_id !== null).length,
        verified_required: mandatoryItems.filter((i) => i.verify_status === 'verified').length,
        rejected_required: mandatoryItems.filter((i) => i.verify_status === 'rejected').length,
        pending_required: mandatoryItems.filter((i) => i.verify_status === 'pending').length,
        outstanding_required: mandatoryItems.filter((i) => i.verify_status !== 'verified').length,
        total_optional: optionalItems.length,
        uploaded_optional: optionalItems.filter((i) => i.document_id !== null).length,
      },
      documents: items,
    };
  }

  static async uploadStudentDocument(
    orgId: string,
    applicationId: string,
    userId: string | null,
    documentTypeId: string,
    file?: Express.Multer.File,
  ) {
    this.validateUploadedFile(file);
    return AdmissionDocumentService.uploadDocument(
      applicationId,
      userId,
      { document_type_id: documentTypeId } as any,
      file,
      orgId,
      false,
    );
  }

  static async getStudentDocumentSignedUrl(
    orgId: string,
    applicationId: string,
    documentId: string,
  ) {
    const doc = await prisma.admission_documents.findFirst({
      where: {
        document_id: documentId,
        application_id: applicationId,
        admissions_applications: { org_id: orgId },
      },
    });
    if (!doc) {
      throw new StudentNotFoundError(documentId);
    }
    const result = await StorageService.getSignedUrl({
      path: doc.storage_path,
      expiresInSeconds: 3600,
    });
    return {
      document_id: doc.document_id,
      signed_url: result.signedUrl,
      expires_at: result.expiresAt,
      original_file_name: doc.original_file_name,
      mime_type: doc.mime_type,
    };
  }

  static async listVerificationQueue(
    orgId: string,
    options: {
      verify_status?: 'pending' | 'verified' | 'rejected';
      search?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const page = options.page && options.page > 0 ? options.page : 1;
    const limit = options.limit && options.limit > 0 ? Math.min(options.limit, 100) : 20;
    const skip = (page - 1) * limit;

    const where: any = {
      admissions_applications: {
        org_id: orgId,
        students: { isNot: null },
      },
    };
    if (options.verify_status) {
      where.verify_status = options.verify_status;
    }
    if (options.search && options.search.trim().length > 0) {
      const q = options.search.trim();
      where.OR = [
        { original_file_name: { contains: q, mode: 'insensitive' } },
        { document_types: { document_name: { contains: q, mode: 'insensitive' } } },
        {
          admissions_applications: {
            students: {
              OR: [
                { first_name: { contains: q, mode: 'insensitive' } },
                { last_name: { contains: q, mode: 'insensitive' } },
                { admission_no: { contains: q, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    const [rows, total] = await Promise.all([
      prisma.admission_documents.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ verify_status: 'asc' }, { uploaded_at: 'desc' }],
        include: {
          document_types: true,
          users_admission_documents_created_byTousers: {
            select: { first_name: true, last_name: true, email: true },
          },
          users_admission_documents_verified_byTousers: {
            select: { first_name: true, last_name: true, email: true },
          },
          admissions_applications: {
            select: {
              application_id: true,
              students: {
                select: {
                  student_id: true,
                  admission_no: true,
                  first_name: true,
                  last_name: true,
                },
              },
            },
          },
        },
      }),
      prisma.admission_documents.count({ where }),
    ]);

    return {
      items: rows.map((r) => {
        const stu = r.admissions_applications?.students;
        const uploader = r.users_admission_documents_created_byTousers;
        const verifier = r.users_admission_documents_verified_byTousers;
        return {
          document_id: r.document_id,
          application_id: r.application_id,
          student_id: stu?.student_id || null,
          admission_no: stu?.admission_no || null,
          student_name: stu ? [stu.first_name, stu.last_name].filter(Boolean).join(' ') : null,
          document_type_id: r.document_type_id,
          document_name: r.document_types?.document_name || 'Document',
          is_mandatory: Boolean(r.document_types?.is_mandatory),
          verify_status: r.verify_status,
          status_label: mapStatusLabel(r.verify_status),
          verification_remarks: r.verification_remarks || null,
          original_file_name: r.original_file_name || null,
          mime_type: r.mime_type || null,
          file_size: r.file_size !== null && r.file_size !== undefined ? Number(r.file_size) : null,
          uploaded_at: r.uploaded_at ? new Date(r.uploaded_at).toISOString() : null,
          uploaded_by_name: uploader
            ? [uploader.first_name, uploader.last_name].filter(Boolean).join(' ') || uploader.email
            : null,
          verified_at: r.verified_at ? new Date(r.verified_at).toISOString() : null,
          verified_by_name: verifier
            ? [verifier.first_name, verifier.last_name].filter(Boolean).join(' ') || verifier.email
            : null,
        };
      }),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  static async listDocumentTypes(orgId: string) {
    const types = await prisma.document_types.findMany({
      where: { org_id: orgId },
      orderBy: [{ display_order: 'asc' }, { document_name: 'asc' }],
    });
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return types.filter((dt) => !uuidRegex.test((dt.document_name || '').trim()));
  }

  static async createDocumentType(
    orgId: string,
    actorId: string | null,
    dto: z.infer<typeof createDocumentTypeSchema>,
  ) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(dto.document_name.trim())) {
      throw new StudentValidationError('Document type name cannot be a raw UUID');
    }
    const existing = await prisma.document_types.findFirst({
      where: {
        org_id: orgId,
        document_name: { equals: dto.document_name, mode: 'insensitive' },
      },
    });
    if (existing) {
      throw new StudentValidationError(
        `Document type '${dto.document_name}' already exists in this organization`,
      );
    }
    return prisma.document_types.create({
      data: {
        org_id: orgId,
        document_name: dto.document_name,
        description: dto.description ?? null,
        is_mandatory: dto.is_mandatory ?? false,
        is_active: dto.is_active ?? true,
        display_order: dto.display_order ?? null,
        created_by: actorId || null,
        updated_by: actorId || null,
      },
    });
  }

  static async updateDocumentType(
    orgId: string,
    documentTypeId: string,
    actorId: string | null,
    dto: z.infer<typeof updateDocumentTypeSchema>,
  ) {
    const existing = await prisma.document_types.findFirst({
      where: { document_type_id: documentTypeId, org_id: orgId },
    });
    if (!existing) {
      throw new StudentNotFoundError(documentTypeId);
    }
    return prisma.document_types.update({
      where: { document_type_id: documentTypeId },
      data: {
        ...(dto.document_name !== undefined ? { document_name: dto.document_name } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.is_mandatory !== undefined ? { is_mandatory: dto.is_mandatory } : {}),
        ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
        ...(dto.display_order !== undefined ? { display_order: dto.display_order } : {}),
        updated_by: actorId || null,
        updated_at: new Date(),
      },
    });
  }
}
