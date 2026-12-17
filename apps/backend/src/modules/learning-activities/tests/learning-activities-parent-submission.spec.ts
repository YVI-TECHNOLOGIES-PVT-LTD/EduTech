import assert from 'assert';
import prisma from '../../../lib/prismaClient';
import { StorageService } from '../../../services/storage.service';
import { LearningActivitiesRepository } from '../learning-activities.repository';
import { LearningActivitiesService } from '../learning-activities.service';
import {
  LearningActivityConflictError,
  LearningActivityForbiddenError,
  LearningActivityValidationError,
} from '../learning-activities.types';
import { validateLearningActivityFileBufferSignature } from '../learning-activities.upload';

function makeFile(name: string, mimeType: string, buffer: Buffer): Express.Multer.File {
  return {
    fieldname: 'files',
    originalname: name,
    encoding: '7bit',
    mimetype: mimeType,
    size: buffer.length,
    buffer,
    stream: null as any,
    destination: '',
    filename: name,
    path: '',
  };
}

async function runTests() {
  console.log('--- Running Parent Learning Activity Document Submission Tests ---');

  // 1. Magic-byte validation: PDF, DOCX, PPTX, DOC, PNG pass; spoofed PDF / DOCX fail
  validateLearningActivityFileBufferSignature(
    makeFile('solar.pdf', 'application/pdf', Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])),
  );
  validateLearningActivityFileBufferSignature(
    makeFile(
      'solar.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
    ),
  );
  validateLearningActivityFileBufferSignature(
    makeFile(
      'slides.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
    ),
  );
  validateLearningActivityFileBufferSignature(
    makeFile(
      'legacy.doc',
      'application/msword',
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    ),
  );
  assert.throws(
    () =>
      validateLearningActivityFileBufferSignature(
        makeFile('fake.pdf', 'application/pdf', Buffer.from([0x50, 0x4b, 0x03, 0x04])),
      ),
    LearningActivityValidationError,
  );
  assert.throws(
    () =>
      validateLearningActivityFileBufferSignature(
        makeFile(
          'fake.docx',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          Buffer.from([0x25, 0x50, 0x44, 0x46]),
        ),
      ),
    LearningActivityValidationError,
  );
  console.log('✓ Test 1 passed: PDF/DOCX/PPTX/DOC signatures validated & spoofed files rejected');

  const origGetParentChild = LearningActivitiesRepository.getParentLinkedChildContext;
  const origGetActivityScoped = LearningActivitiesRepository.getActivityByIdScoped;
  const origEnrich = LearningActivitiesRepository.enrichActivitiesWithStudentSubmissions;
  const origGetAttempts = LearningActivitiesRepository.getStudentSubmissionsForActivity;
  const origCheckPre = LearningActivitiesRepository.checkStudentPreSubmissionState;
  const origCreateSub = LearningActivitiesRepository.createSubmissionWithFiles;
  const origGetSub = LearningActivitiesRepository.getSubmissionByIdScoped;
  const origUpload = StorageService.uploadFile;
  const origDelete = StorageService.deleteFile;
  const origTx = prisma.$transaction;

  try {
    const childCtx = {
      student_id: 'stu-1',
      org_id: 'org-1',
      user_id: null,
      full_name: 'Black John',
      admission_no: 'GWS_2026_000100',
      enrollment_id: 'enr-1',
      section_id: 'sec-6a',
      section_name: 'A',
      academic_year_grade_id: 'ayg-6',
      grade_id: 'g-6',
      grade_name: 'Grade 6',
      academic_year_id: 'ay-2026',
      academic_year_name: '2026-2027',
    };

    const publishedProject: any = {
      activity_id: 'act-solar',
      org_id: 'org-1',
      section_id: 'sec-6a',
      activity_type: 'project',
      activity_subtype: 'project',
      activity_status: 'published',
      title: 'Solar System',
      instructions: 'Make it perfect',
      due_at: new Date(Date.now() + 86400000).toISOString(),
      maximum_marks: 20,
      grading_enabled: true,
      can_submit: true,
      submission_block_reason: null,
    };

    // 2. getParentChildActivityDetail exposes can_submit: true for published project
    LearningActivitiesRepository.getParentLinkedChildContext = async () => childCtx;
    LearningActivitiesRepository.getActivityByIdScoped = async () => publishedProject;
    LearningActivitiesRepository.enrichActivitiesWithStudentSubmissions = async (_o, _s, list) =>
      list.map((a) => ({ ...a, can_submit: true, submission_block_reason: null }));
    LearningActivitiesRepository.getStudentSubmissionsForActivity = async () => [];

    const detail = await LearningActivitiesService.getParentChildActivityDetail(
      'org-1',
      'parent-u1',
      'stu-1',
      'act-solar',
      'parent@example.com',
    );
    assert.strictEqual(detail.activity.can_submit, true);
    assert.strictEqual(detail.activity.submission_block_reason, null);
    console.log(
      '✓ Test 2 passed: Parent detail exposes can_submit=true for published Digital Project',
    );

    // 3. submitParentChildProjectAttempt uploads file, creates submission & returns created DTO
    let uploadedPath = '';
    LearningActivitiesRepository.checkStudentPreSubmissionState = async () => ({
      activity: publishedProject,
      nextAttemptNumber: 1,
      latestSubmission: null,
    });
    StorageService.uploadFile = async ({ path }) => {
      uploadedPath = path;
      return { path, fullPath: path };
    };
    StorageService.deleteFile = async () => null;
    (prisma as any).$transaction = async (fn: any) => fn({});
    LearningActivitiesRepository.createSubmissionWithFiles = async () => 'sub-1';
    LearningActivitiesRepository.getSubmissionByIdScoped = async () =>
      ({
        submission_id: 'sub-1',
        activity_id: 'act-solar',
        student_id: 'stu-1',
        submission_status: 'submitted',
        files: [{ submission_file_id: 'f-1', original_file_name: 'solar.pdf' }],
      }) as any;

    const created = await LearningActivitiesService.submitParentChildProjectAttempt(
      'org-1',
      'parent-u1',
      'stu-1',
      'act-solar',
      'Attached my Solar System PDF',
      [makeFile('solar.pdf', 'application/pdf', Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))],
      'parent@example.com',
    );
    assert.strictEqual(created.submission_id, 'sub-1');
    assert.strictEqual(created.submission_status, 'submitted');
    assert.ok(uploadedPath.includes('/stu-1/attempt-1/'));
    console.log('✓ Test 3 passed: Parent uploads PDF and submits on behalf of linked child');

    // 4. Negative: unrelated parent is blocked with 403 Forbidden
    LearningActivitiesRepository.getParentLinkedChildContext = async () => null;
    await assert.rejects(
      () =>
        LearningActivitiesService.submitParentChildProjectAttempt(
          'org-1',
          'other-parent',
          'stu-1',
          'act-solar',
          'Notes',
          [],
        ),
      LearningActivityForbiddenError,
    );

    // 5. Negative: expired deadline / closed window is blocked with 409 Conflict
    LearningActivitiesRepository.getParentLinkedChildContext = async () => childCtx;
    LearningActivitiesRepository.checkStudentPreSubmissionState = async () => ({
      activity: {
        ...publishedProject,
        can_submit: false,
        submission_block_reason: 'The submission deadline has passed.',
      },
      nextAttemptNumber: 1,
      latestSubmission: null,
    });
    await assert.rejects(
      () =>
        LearningActivitiesService.submitParentChildProjectAttempt(
          'org-1',
          'parent-u1',
          'stu-1',
          'act-solar',
          'Late notes',
          [],
        ),
      LearningActivityConflictError,
    );
    console.log('✓ Test 4 passed: Unrelated parent & expired deadline rejections enforced');
  } finally {
    LearningActivitiesRepository.getParentLinkedChildContext = origGetParentChild;
    LearningActivitiesRepository.getActivityByIdScoped = origGetActivityScoped;
    LearningActivitiesRepository.enrichActivitiesWithStudentSubmissions = origEnrich;
    LearningActivitiesRepository.getStudentSubmissionsForActivity = origGetAttempts;
    LearningActivitiesRepository.checkStudentPreSubmissionState = origCheckPre;
    LearningActivitiesRepository.createSubmissionWithFiles = origCreateSub;
    LearningActivitiesRepository.getSubmissionByIdScoped = origGetSub;
    StorageService.uploadFile = origUpload;
    StorageService.deleteFile = origDelete;
    (prisma as any).$transaction = origTx;
  }

  console.log('ALL PARENT DOCUMENT SUBMISSION TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Parent submission spec failed:', err);
  process.exit(1);
});
