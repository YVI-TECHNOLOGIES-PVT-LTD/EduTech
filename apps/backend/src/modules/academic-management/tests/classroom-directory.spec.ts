import assert from 'node:assert/strict';
import prisma from '../../../lib/prismaClient';
import { ClassroomDirectoryService } from '../services/classroom-directory.service';

async function runTests() {
  const orgId = '11111111-1111-1111-1111-111111111111';
  const yearId = '22222222-2222-2222-2222-222222222222';
  const aygId = '33333333-3333-3333-3333-333333333333';
  const gradeId = '44444444-4444-4444-4444-444444444444';
  const sectionAId = '55555555-5555-5555-5555-555555555555';
  const sectionBId = '66666666-6666-6666-6666-666666666666';
  const aygsMathId = '77777777-7777-7777-7777-777777777777';
  const aygsSciId = '88888888-8888-8888-8888-888888888888';

  (prisma.academic_years as any).findMany = async () => [
    {
      academic_year_id: yearId,
      academic_year_name: '2026-2027',
      status: 'teaching',
      start_date: new Date('2026-04-01'),
      end_date: new Date('2027-03-31'),
    },
  ];

  (prisma.academic_year_grades as any).findMany = async () => [
    {
      academic_year_grade_id: aygId,
      grades: {
        grade_id: gradeId,
        grade_code: 'G7',
        grade_name: 'Grade 7',
        display_order: 7,
      },
      academic_year_grade_subjects: [
        { academic_year_grade_subject_id: aygsMathId, subject_id: 'subj-math' },
        { academic_year_grade_subject_id: aygsSciId, subject_id: 'subj-sci' },
      ],
      sections: [
        {
          section_id: sectionAId,
          section_name: 'A',
          room_no: '101',
          capacity: 40,
          is_active: true,
          class_teacher_id: 'staff-1',
          staff: {
            staff_id: 'staff-1',
            employee_code: 'EMP-01',
            designations: { designation_name: 'Senior Teacher' },
            users_staff_user_idTousers: {
              first_name: 'Meera',
              last_name: 'Nair',
              avatar_url: null,
            },
          },
          section_subject_faculty_assignments: [
            {
              faculty_assignment_id: 'fa-1',
              academic_year_grade_subject_id: aygsMathId,
              staff_id: 'staff-2',
            },
          ],
        },
        {
          section_id: sectionBId,
          section_name: 'B',
          room_no: '102',
          capacity: 40,
          is_active: true,
          class_teacher_id: null,
          staff: null,
          section_subject_faculty_assignments: [],
        },
      ],
    },
  ];

  (prisma.student_enrollments as any).groupBy = async () => [
    { section_id: sectionAId, _count: { enrollment_id: 28 } },
  ];

  const dir = await ClassroomDirectoryService.getDirectory(orgId, {});
  assert.equal(dir.summary.totalClasses, 1);
  assert.equal(dir.summary.totalSections, 2);
  assert.equal(dir.summary.totalEnrolledStudents, 28);
  assert.equal(dir.summary.totalSubjects, 2);
  assert.equal(dir.summary.totalAssignedTeachers, 2);
  assert.equal(dir.summary.sectionsWithoutClassTeachers, 1);
  assert.equal(dir.summary.subjectsWithoutAssignedTeachers, 3);
  assert.equal(dir.groups[0].sections[0].completenessStatus, 'PARTIAL');
  assert.equal(dir.groups[0].sections[1].completenessStatus, 'UNASSIGNED');

  // Test students query includes students without roll numbers
  (prisma.sections as any).findFirst = async () => ({
    section_id: sectionAId,
    academic_year_grade_id: aygId,
  });
  (prisma.student_enrollments as any).count = async () => 2;
  (prisma.student_enrollments as any).findMany = async () => [
    {
      enrollment_id: 'enr-1',
      roll_number: '01',
      enrollment_date: new Date('2026-04-02'),
      status: 'teaching',
      students: {
        student_id: 'stu-1',
        admission_no: 'ADM-001',
        first_name: 'Aarav',
        last_name: 'Sharma',
        status: 'teaching',
        users_students_user_idTousers: { avatar_url: null },
      },
    },
    {
      enrollment_id: 'enr-2',
      roll_number: null,
      enrollment_date: new Date('2026-04-03'),
      status: 'teaching',
      students: {
        student_id: 'stu-2',
        admission_no: 'ADM-002',
        first_name: 'Diya',
        last_name: 'Verma',
        status: 'teaching',
        users_students_user_idTousers: { avatar_url: null },
      },
    },
  ];

  const stuPage = await ClassroomDirectoryService.getSectionStudents(orgId, sectionAId, {
    page: 1,
    limit: 25,
  });
  assert.equal(stuPage.items.length, 2);
  assert.equal(stuPage.items[1].studentId, 'stu-2');
  assert.equal(stuPage.items[1].rollNumber, null);

  console.log('All ClassroomDirectoryService unit tests passed.');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
