import assert from 'assert';
import prisma from '../../../lib/prismaClient';
import { AdmissionDocumentService } from '../services/admission.document.service';
import { AdmissionDocumentRepository } from '../repositories/admission.document.repository';
import { AdmissionRepository } from '../repositories/admission.repository';

async function runTests() {
  console.log('--- Running Admission Document Verification & BigInt Serialization Spec ---');

  // 1. Test computeAggregateVerificationStatus
  const docTypes = [
    { document_type_id: 'dt-birth', is_mandatory: true },
    { document_type_id: 'dt-tc', is_mandatory: true },
    { document_type_id: 'dt-photo', is_mandatory: false },
  ];

  assert.strictEqual(
    AdmissionDocumentService.computeAggregateVerificationStatus(docTypes, [
      { document_type_id: 'dt-birth', verify_status: 'verified' },
    ]),
    'MISSING DOCUMENTS',
    'Missing mandatory TC must yield MISSING DOCUMENTS',
  );

  assert.strictEqual(
    AdmissionDocumentService.computeAggregateVerificationStatus(docTypes, [
      { document_type_id: 'dt-birth', verify_status: 'verified' },
      { document_type_id: 'dt-tc', verify_status: 'rejected' },
    ]),
    'REJECTED',
    'Rejected mandatory TC must yield REJECTED',
  );

  assert.strictEqual(
    AdmissionDocumentService.computeAggregateVerificationStatus(docTypes, [
      { document_type_id: 'dt-birth', verify_status: 'verified' },
      { document_type_id: 'dt-tc', verify_status: 'verified' },
    ]),
    'VERIFIED',
    'All mandatory verified must yield VERIFIED',
  );

  assert.strictEqual(
    AdmissionDocumentService.computeAggregateVerificationStatus(docTypes, [
      { document_type_id: 'dt-birth', verify_status: 'verified' },
      { document_type_id: 'dt-tc', verify_status: 'pending' },
    ]),
    'PARTIALLY VERIFIED',
    'One mandatory verified and one pending must yield PARTIALLY VERIFIED',
  );

  assert.strictEqual(
    AdmissionDocumentService.computeAggregateVerificationStatus(docTypes, [
      { document_type_id: 'dt-birth', verify_status: 'pending' },
      { document_type_id: 'dt-tc', verify_status: 'pending' },
    ]),
    'PENDING',
    'All pending must yield PENDING',
  );
  console.log('✓ Test 1 passed: computeAggregateVerificationStatus');

  // 2. Test verifyDocument returns JSON-serializable DTO even with BigInt file_size
  const origFindById = AdmissionDocumentRepository.findById;
  const origVerify = AdmissionDocumentRepository.verify;
  const origAppFindById = AdmissionRepository.findById;
  const origFindByAppId = AdmissionDocumentRepository.findByApplicationId;
  const origTransaction = prisma.$transaction;

  try {
    const sampleDoc = {
      document_id: '11111111-1111-4111-8111-111111111111',
      application_id: '22222222-2222-4222-8222-222222222222',
      document_type_id: 'dt-tc',
      storage_path: 'admissions/app-1/tc.pdf',
      original_file_name: 'tc.pdf',
      mime_type: 'application/pdf',
      file_size: BigInt(245760),
      verify_status: 'pending',
      verification_remarks: null,
      uploaded_at: new Date('2026-12-10T10:00:00Z'),
      verified_by: null,
      verified_at: null,
      document_types: { document_name: 'Transfer Certificate (TC)' },
      admissions_applications: { org_id: 'org-1' },
    };

    AdmissionDocumentRepository.findById = async () => sampleDoc as any;
    AdmissionDocumentRepository.verify = async (docId, verifiedBy, dto) =>
      ({
        ...sampleDoc,
        document_id: docId,
        verify_status: dto.verify_status,
        verification_remarks: dto.verification_remarks || null,
        verified_by: verifiedBy,
        verified_at: new Date('2026-12-11T10:00:00Z'),
      }) as any;

    const verifyResult = await AdmissionDocumentService.verifyDocument(
      sampleDoc.document_id,
      '33333333-3333-4333-8333-333333333333',
      { verify_status: 'verified', verification_remarks: 'Legible original TC' },
      'org-1',
      { roles: ['FRONT_OFFICE'], permissions: ['admission.review'] },
    );

    const verifyJson = JSON.stringify(verifyResult);
    const parsedVerify = JSON.parse(verifyJson);
    assert.strictEqual(parsedVerify.file_size, 245760);
    assert.strictEqual(parsedVerify.verify_status, 'verified');
    assert.strictEqual(parsedVerify.document_type_name, 'Transfer Certificate (TC)');
    console.log('✓ Test 2 passed: verifyDocument serializes BigInt file_size cleanly');

    // 3. Test getDocumentsByApplication serializes BigInt file_size cleanly
    AdmissionRepository.findById = async () =>
      ({ application_id: sampleDoc.application_id }) as any;
    AdmissionDocumentRepository.findByApplicationId = async () => [sampleDoc as any];

    const listResult = await AdmissionDocumentService.getDocumentsByApplication(
      sampleDoc.application_id,
      'org-1',
    );
    const parsedList = JSON.parse(JSON.stringify(listResult));
    assert.strictEqual(parsedList.length, 1);
    assert.strictEqual(parsedList[0].file_size, 245760);
    console.log('✓ Test 3 passed: getDocumentsByApplication serializes BigInt file_size cleanly');

    // 4. Test bulkVerifyDocuments serializes BigInt file_size and blocks PARENT
    await assert.rejects(
      () =>
        AdmissionDocumentService.bulkVerifyDocuments(
          '33333333-3333-4333-8333-333333333333',
          { document_ids: [sampleDoc.document_id], verify_status: 'verified' },
          'org-1',
          { roles: ['PARENT'], permissions: [] },
        ),
      /not authorized/i,
    );

    const origPrismaDocFindMany = prisma.admission_documents.findMany;
    const origPrismaDocTypesFindMany = prisma.document_types.findMany;

    (prisma.admission_documents as any).findMany = async (args: any) => {
      if (args?.select) {
        return [
          { document_type_id: 'dt-birth', verify_status: 'verified' },
          { document_type_id: 'dt-tc', verify_status: 'verified' },
        ];
      }
      return [sampleDoc];
    };
    (prisma.document_types as any).findMany = async () => [
      { document_type_id: 'dt-birth', is_mandatory: true },
      { document_type_id: 'dt-tc', is_mandatory: true },
    ];

    (prisma as any).$transaction = async (fn: any) => {
      const tx = {
        admission_documents: {
          updateMany: async () => ({ count: 1 }),
          update: async () => ({
            ...sampleDoc,
            verify_status: 'verified',
            verified_by: '33333333-3333-4333-8333-333333333333',
            verified_at: new Date('2026-12-11T10:00:00Z'),
          }),
        },
      };
      return fn(tx);
    };

    const bulkResult = await AdmissionDocumentService.bulkVerifyDocuments(
      '33333333-3333-4333-8333-333333333333',
      {
        document_ids: [sampleDoc.document_id],
        verify_status: 'verified',
        application_id: sampleDoc.application_id,
      },
      'org-1',
      { roles: ['ADMIN'], permissions: ['admission.review'] },
    );

    const parsedBulk = JSON.parse(JSON.stringify(bulkResult));
    assert.strictEqual(parsedBulk.updated_count, 1);
    assert.strictEqual(parsedBulk.updated_documents[0].file_size, 245760);
    assert.strictEqual(
      parsedBulk.aggregate_status_by_application[sampleDoc.application_id],
      'VERIFIED',
    );
    console.log(
      '✓ Test 4 passed: bulkVerifyDocuments serializes BigInt & computes aggregate status',
    );

    // 5. Regression: getDocumentTypes filters out UUID-named legacy rows, and uploadDocument never creates UUID document_types
    const origDocTypesFindMany = prisma.document_types.findMany;
    const origDocTypesCreate = prisma.document_types.create;
    const origDocTypesFindFirst = prisma.document_types.findFirst;
    const origAppSubCtx = AdmissionRepository.findSubmissionContextById;
    try {
      (prisma.document_types as any).findMany = async () => [
        { document_type_id: 'dt-1', document_name: 'Birth Certificate', is_mandatory: true },
        {
          document_type_id: 'dt-bad',
          document_name: '102b9b61-6a7d-4c3f-8541-d946d092512c',
          is_mandatory: false,
        },
      ];
      const filteredTypes = await AdmissionDocumentService.getDocumentTypes('org-1');
      assert.strictEqual(filteredTypes.length, 1);
      assert.strictEqual(filteredTypes[0].document_name, 'Birth Certificate');

      let createdUuidDocType = false;
      (prisma.document_types as any).create = async () => {
        createdUuidDocType = true;
        return {};
      };
      (prisma.document_types as any).findFirst = async () => null;
      AdmissionRepository.findSubmissionContextById = async () =>
        ({ application_id: 'app-1', org_id: 'org-1' }) as any;

      await assert.rejects(async () => {
        await AdmissionDocumentService.uploadDocument('app-1', 'user-1', {
          document_code: '204e0735-432b-4eb4-bec1-a113620ca03b',
          file_path: 'dummy/path.pdf',
        });
      });
      assert.strictEqual(createdUuidDocType, false);
      console.log('✓ Test 5 passed: UUID-named document_types are filtered and never auto-created');
    } finally {
      (prisma.document_types as any).findMany = origDocTypesFindMany;
      (prisma.document_types as any).create = origDocTypesCreate;
      (prisma.document_types as any).findFirst = origDocTypesFindFirst;
      AdmissionRepository.findSubmissionContextById = origAppSubCtx;
    }
  } finally {
    AdmissionDocumentRepository.findById = origFindById;
    AdmissionDocumentRepository.verify = origVerify;
    AdmissionRepository.findById = origAppFindById;
    AdmissionDocumentRepository.findByApplicationId = origFindByAppId;
    (prisma as any).$transaction = origTransaction;
  }

  console.log('ALL DOCUMENT VERIFICATION TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
