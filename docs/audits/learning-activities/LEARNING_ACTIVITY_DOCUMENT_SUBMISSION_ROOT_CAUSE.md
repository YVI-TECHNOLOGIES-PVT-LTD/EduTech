# Learning Activity Document Upload & Submission Root-Cause Report

## 1. Root Cause Summary

Teachers could create and publish **Digital Project** (`activity_type: 'project'`, `activity_subtype: 'project'`) activities with Document / File Upload delivery, and **Student Portal** (`StudentLearningActivitiesPage.tsx`) had a submission composer, **but**:

1. **Parent Portal Was Strictly Read-Only (`ParentLearningActivitiesPage.tsx` & `learning-activities.routes.ts`)**:
   - `LearningActivitiesService.getParentChildActivityDetail` hardcoded `can_submit: false` and `submission_block_reason: 'Parent portal is read-only.'`.
   - `parentRouter` in `learning-activities.routes.ts` exposed only `GET` routes and had no `POST /children/:childId/activities/:activityId/submit` endpoint.
   - `ParentLearningActivitiesPage.tsx` had no upload/submission composer and displayed `"No digital submission uploaded yet by the student."` with no action button.
   - Since parents submit work on behalf of younger linked children (e.g., Grade 1–6) from the Parent Portal, the upload & submit workflow was completely blocked.

2. **Office Document Signature Validation & Format Support (`learning-activities.upload.ts`)**:
   - `detectLearningActivityBufferMimeType` did not recognize ZIP-based Office Open XML (`.docx`, `.pptx` -> `PK\x03\x04`) or OLE2 legacy Office (`.doc`, `.ppt` -> `D0 CF 11 E0 A1 B1 1A E1`), causing `validateLearningActivityFileBufferSignature` to reject valid Word/PowerPoint documents as `"Corrupted or unsupported binary signature"`.
   - `ALLOWED_MIME_TYPES` and `ALLOWED_EXTENSIONS` also omitted `.ppt` / `.pptx`, and `StudentLearningActivitiesPage.tsx` `<input accept="...">` omitted `.doc,.docx,.ppt,.pptx`.

3. **Parent Child Enrollment Resolution (`learning-activities.repository.ts`)**:
   - `getParentLinkedChildContext` previously lacked the unclaimed parent-email fallback and did not prioritize `'teaching'` / `'open'` academic years when ordering active enrollments.

---

## 2. Actual Delivery Format Mapping

| Teacher Activity Type                    | Stored `activity_type` | Stored `activity_subtype`         | Student / Parent Action                                                                         |
| ---------------------------------------- | ---------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Digital Project (Document / File Upload) | `project`              | `project`                         | Upload up to 5 files (PDF, DOC, DOCX, PPT, PPTX, JPG, PNG, WEBP, etc. ≤ 10 MB) + optional notes |
| Coding Lab                               | `project`              | `coding_lab`                      | Submit code via `CodingWorkspace`                                                               |
| Video Presentation                       | `project`              | `video_submission`                | Upload MP4/WebM/MOV ≤ 10 MB                                                                     |
| Audio Submission                         | `project`              | `audio_submission`                | Record or upload MP3/WAV/M4A/WEBM ≤ 10 MB                                                       |
| Gamified Quiz                            | `project`              | `quiz`                            | Submit answers via `GamifiedQuizView`                                                           |
| Peer Learning / Collaborative            | `project`              | `peer_learning` / `collaborative` | Upload project files + notes                                                                    |
| Homework (Offline)                       | `homework`             | `homework`                        | Read-only (no digital upload)                                                                   |

---

## 3. API Response & Submission Flow

- `GET /api/v1/learning-activities/parent/children/:childId/activities/:activityId` now returns `enriched` with real `can_submit` and `submission_block_reason` computed from `activity_status`, `activity_type`, `due_at`, `late_submission_authorized_until`, and `my_latest_submission`.
- `POST /api/v1/learning-activities/parent/children/:childId/activities/:activityId/submit` validates parent-child ownership via `LearningActivitiesRepository.getParentLinkedChildContext`, validates buffer magic bytes & file size, uploads files to private Supabase Storage (`StorageService.uploadFile`), persists `learning_activity_submissions` + `learning_activity_submission_files` in a transaction, rolls back storage objects on failure, and dispatches `learning_submission.created` notifications to the teacher.

---

## 4. Database Models (Preserved Unchanged)

- `learning_activities`
- `learning_activity_submissions`
- `learning_activity_submission_files`
- `learning_activity_submission_reviews`
- `parents`, `student_parents`, `students`, `student_enrollments`

Zero DDL or `schema.prisma` changes were made.

---

## 5. Files Modified

- `apps/backend/src/modules/learning-activities/learning-activities.upload.ts`
- `apps/backend/src/modules/learning-activities/learning-activities.routes.ts`
- `apps/backend/src/modules/learning-activities/learning-activities.controller.ts`
- `apps/backend/src/modules/learning-activities/learning-activities.service.ts`
- `apps/backend/src/modules/learning-activities/learning-activities.repository.ts`
- `apps/web_app/src/shared/api/endpoints.ts`
- `apps/web_app/src/shared/api/learningActivities.api.ts`
- `apps/web_app/src/modules/learning-activities/pages/ParentLearningActivitiesPage.tsx`
- `apps/web_app/src/modules/learning-activities/pages/StudentLearningActivitiesPage.tsx`
- `apps/backend/src/modules/learning-activities/tests/learning-activities-parent-submission.spec.ts`

---

## 6. Mobile Consistency

- Verified `apps/mobile_app/src` currently has no Learning Activities module.

---

## 7. Remaining Items

- Live end-to-end verification in staging against Supabase Storage & PostgreSQL after deploying the updated backend and web builds.
