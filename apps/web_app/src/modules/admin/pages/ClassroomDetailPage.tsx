import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Info,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { PageContainer, PageHeader } from '@/components/layout/PageLayout';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  SectionDetailSubjectDto,
  useAssignSectionClassTeacherMutation,
  useAssignSectionSubjectTeacherMutation,
  useGetClassroomSectionDetailQuery,
  useGetClassroomSectionStudentsQuery,
  useGetEligibleTeachersForClassroomQuery,
  useRemoveSectionSubjectTeacherMutation,
} from '@/api/classroomDirectory.api';

export const ClassroomDetailPage: React.FC = () => {
  const { sectionId = '' } = useParams<{ sectionId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<string>('overview');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [studentPage, setStudentPage] = useState<number>(1);

  // Class Teacher modal state
  const [classTeacherDialogOpen, setClassTeacherDialogOpen] = useState<boolean>(false);
  const [teacherSearch, setTeacherSearch] = useState<string>('');
  const [selectedClassTeacherId, setSelectedClassTeacherId] = useState<string>('');
  const [removeCtConfirmOpen, setRemoveCtConfirmOpen] = useState<boolean>(false);

  // Subject Teacher modal state
  const [subjectDialogTarget, setSubjectDialogTarget] = useState<SectionDetailSubjectDto | null>(
    null,
  );
  const [selectedSubjectTeacherId, setSelectedSubjectTeacherId] = useState<string>('');
  const [selectedAssignmentRole, setSelectedAssignmentRole] = useState<
    'primary' | 'co_teacher' | 'lab_assistant'
  >('primary');
  const [removeSubjectAssignment, setRemoveSubjectAssignment] = useState<{
    facultyAssignmentId: string;
    teacherName: string;
    subjectName: string;
  } | null>(null);

  const userPermissions = user?.permissions || [];
  const userRoles = (user?.roles || []).map((r) => r.toUpperCase());
  const canManageAssignments =
    userPermissions.includes('ACADEMIC_ASSIGN_FACULTY') ||
    userPermissions.includes('ACADEMIC_SETUP') ||
    userRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'SYSTEM_ADMIN', 'PRINCIPAL'].includes(r));

  const {
    data: detail,
    isLoading,
    isError,
    refetch,
  } = useGetClassroomSectionDetailQuery(sectionId, { skip: !sectionId });

  const {
    data: studentsData,
    isLoading: isLoadingStudents,
    isFetching: isFetchingStudents,
  } = useGetClassroomSectionStudentsQuery(
    {
      sectionId,
      search: studentSearch.trim() || undefined,
      page: studentPage,
      limit: 25,
    },
    { skip: !sectionId },
  );

  const { data: eligibleTeachers = [], isFetching: isFetchingTeachers } =
    useGetEligibleTeachersForClassroomQuery(
      { search: teacherSearch.trim() || undefined },
      { skip: !classTeacherDialogOpen && !subjectDialogTarget },
    );

  const [assignClassTeacher, { isLoading: isSavingClassTeacher }] =
    useAssignSectionClassTeacherMutation();
  const [assignSubjectTeacher, { isLoading: isSavingSubjectTeacher }] =
    useAssignSectionSubjectTeacherMutation();
  const [removeSubjectTeacher, { isLoading: isRemovingSubjectTeacher }] =
    useRemoveSectionSubjectTeacherMutation();

  const handleSaveClassTeacher = async () => {
    if (!selectedClassTeacherId) {
      toast.error('Please select a teacher.');
      return;
    }
    try {
      await assignClassTeacher({ sectionId, staffId: selectedClassTeacherId }).unwrap();
      toast.success('Class Teacher assignment updated.');
      setClassTeacherDialogOpen(false);
      setSelectedClassTeacherId('');
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to assign Class Teacher.');
    }
  };

  const handleRemoveClassTeacher = async () => {
    try {
      await assignClassTeacher({ sectionId, staffId: null }).unwrap();
      toast.success('Class Teacher assignment removed.');
      setRemoveCtConfirmOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to remove Class Teacher.');
    }
  };

  const handleSaveSubjectTeacher = async () => {
    if (!subjectDialogTarget || !selectedSubjectTeacherId) {
      toast.error('Please select a teacher.');
      return;
    }
    try {
      await assignSubjectTeacher({
        section_id: sectionId,
        academic_year_grade_subject_id: subjectDialogTarget.academicYearGradeSubjectId,
        staff_id: selectedSubjectTeacherId,
        assignment_role: selectedAssignmentRole,
      }).unwrap();
      toast.success(`Teacher assigned to ${subjectDialogTarget.subjectName}.`);
      setSubjectDialogTarget(null);
      setSelectedSubjectTeacherId('');
      setSelectedAssignmentRole('primary');
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to assign subject teacher.');
    }
  };

  const handleConfirmRemoveSubjectTeacher = async () => {
    if (!removeSubjectAssignment) return;
    try {
      await removeSubjectTeacher({
        facultyAssignmentId: removeSubjectAssignment.facultyAssignmentId,
        sectionId,
      }).unwrap();
      toast.success(
        `Removed ${removeSubjectAssignment.teacherName} from ${removeSubjectAssignment.subjectName}.`,
      );
      setRemoveSubjectAssignment(null);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || 'Failed to remove subject teacher.');
    }
  };

  if (isLoading) {
    return (
      <PageContainer>
        <Card className="p-12 rounded-2xl border-border bg-card flex items-center justify-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading classroom profile...</span>
        </Card>
      </PageContainer>
    );
  }

  if (isError || !detail) {
    return (
      <PageContainer>
        <Card className="p-10 rounded-2xl border-destructive/40 bg-card text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
          <h2 className="text-base font-bold text-foreground">Classroom Not Found</h2>
          <p className="text-xs text-muted-foreground">
            The requested section could not be loaded or belongs to another organization.
          </p>
          <div className="flex justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/app/admin/classroom-directory')}
              className="rounded-xl"
            >
              Back to Directory
            </Button>
            <Button type="button" onClick={() => refetch()} className="rounded-xl">
              Retry
            </Button>
          </div>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer data-testid="classroom-detail-page">
      <PageHeader
        title={`${detail.gradeName} – Section ${detail.sectionName}`}
        description={`Academic Year: ${detail.academicYearName}${detail.roomNo ? ` • Room ${detail.roomNo}` : ''}`}
        badge={
          <Badge variant="secondary" className="text-[10px] font-bold uppercase tracking-wider">
            {detail.completionPercent}% Assignment Ready
          </Badge>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/app/admin/classroom-directory')}
            className="rounded-xl gap-1.5 text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Classroom Directory</span>
          </Button>
        }
      />

      {/* Top Quick Overview Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <Card className="p-3.5 rounded-xl border-border bg-card">
          <div className="text-[10px] font-bold uppercase text-muted-foreground">Academic Year</div>
          <div className="text-sm font-extrabold text-foreground mt-0.5">
            {detail.academicYearName}
          </div>
        </Card>
        <Card className="p-3.5 rounded-xl border-border bg-card">
          <div className="text-[10px] font-bold uppercase text-muted-foreground">Class</div>
          <div className="text-sm font-extrabold text-foreground mt-0.5">{detail.gradeName}</div>
        </Card>
        <Card className="p-3.5 rounded-xl border-border bg-card">
          <div className="text-[10px] font-bold uppercase text-muted-foreground">Section</div>
          <div className="text-sm font-extrabold text-foreground mt-0.5">
            Section {detail.sectionName}
          </div>
        </Card>
        <Card className="p-3.5 rounded-xl border-border bg-card">
          <div className="text-[10px] font-bold uppercase text-muted-foreground">
            Total Students
          </div>
          <div className="text-sm font-extrabold text-foreground mt-0.5">{detail.studentCount}</div>
        </Card>
        <Card className="p-3.5 rounded-xl border-border bg-card">
          <div className="text-[10px] font-bold uppercase text-muted-foreground">
            Total Subjects
          </div>
          <div className="text-sm font-extrabold text-foreground mt-0.5">{detail.subjectCount}</div>
        </Card>
        <Card className="p-3.5 rounded-xl border-border bg-card">
          <div className="text-[10px] font-bold uppercase text-muted-foreground">Class Teacher</div>
          <div className="text-sm font-extrabold text-foreground mt-0.5 truncate">
            {detail.classTeacher?.fullName || 'Not Assigned'}
          </div>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-muted/60 p-1.5 rounded-2xl">
          <TabsTrigger value="overview" className="rounded-xl text-xs font-bold gap-1.5">
            <Info className="w-3.5 h-3.5" />
            <span>Overview</span>
          </TabsTrigger>
          <TabsTrigger value="students" className="rounded-xl text-xs font-bold gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Students ({detail.studentCount})</span>
          </TabsTrigger>
          <TabsTrigger value="subjects" className="rounded-xl text-xs font-bold gap-1.5">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Subjects &amp; Teachers ({detail.subjectCount})</span>
          </TabsTrigger>
          <TabsTrigger value="class-teacher" className="rounded-xl text-xs font-bold gap-1.5">
            <UserCheck className="w-3.5 h-3.5" />
            <span>Class Teacher</span>
          </TabsTrigger>
          <TabsTrigger value="summary" className="rounded-xl text-xs font-bold gap-1.5">
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Teaching Assignment Summary</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="space-y-6">
          {detail.alerts.length > 0 && (
            <div className="space-y-2">
              {detail.alerts.map((alert, idx) => (
                <Card
                  key={idx}
                  className={`p-4 rounded-xl border flex items-center gap-3 text-xs sm:text-sm ${
                    alert.severity === 'warning'
                      ? 'border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 text-amber-950 dark:text-amber-200'
                      : 'border-blue-500/40 bg-blue-50/70 dark:bg-blue-950/20 text-blue-950 dark:text-blue-200'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="font-semibold">{alert.message}</span>
                </Card>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-6 rounded-2xl border-border bg-card space-y-4">
              <h2 className="text-base font-extrabold text-foreground">Classroom Information</h2>
              <dl className="space-y-2.5 text-xs sm:text-sm">
                <div className="flex justify-between border-b border-border/60 pb-2">
                  <dt className="text-muted-foreground">Class / Grade</dt>
                  <dd className="font-bold text-foreground">
                    {detail.gradeName} ({detail.gradeCode})
                  </dd>
                </div>
                <div className="flex justify-between border-b border-border/60 pb-2">
                  <dt className="text-muted-foreground">Section</dt>
                  <dd className="font-bold text-foreground">Section {detail.sectionName}</dd>
                </div>
                <div className="flex justify-between border-b border-border/60 pb-2">
                  <dt className="text-muted-foreground">Academic Year</dt>
                  <dd className="font-bold text-foreground">
                    {detail.academicYearName} ({detail.academicYearStatus})
                  </dd>
                </div>
                <div className="flex justify-between border-b border-border/60 pb-2">
                  <dt className="text-muted-foreground">Room / Capacity</dt>
                  <dd className="font-bold text-foreground">
                    {detail.roomNo || 'Not specified'}
                    {detail.capacity ? ` (Capacity: ${detail.capacity})` : ''}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Assignment Completion</dt>
                  <dd className="font-bold text-foreground">
                    {detail.assignedSubjectsCount}/{detail.subjectCount} subjects •{' '}
                    {detail.classTeacher ? 'Class Teacher Assigned' : 'Class Teacher Unassigned'}
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="p-6 rounded-2xl border-border bg-card space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-foreground">
                  Designated Class Teacher
                </h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveTab('class-teacher')}
                  className="rounded-xl text-xs"
                >
                  Manage
                </Button>
              </div>
              {detail.classTeacher ? (
                <div className="flex items-center gap-4 p-4 rounded-xl bg-muted/40 border border-border">
                  <div className="w-12 h-12 rounded-xl bg-[#063F40] text-white flex items-center justify-center font-extrabold text-base shrink-0 overflow-hidden">
                    {detail.classTeacher.avatarUrl ? (
                      <img
                        src={detail.classTeacher.avatarUrl}
                        alt={detail.classTeacher.fullName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      detail.classTeacher.fullName.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm text-foreground truncate">
                      {detail.classTeacher.fullName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {detail.classTeacher.employeeCode}
                      {detail.classTeacher.designation
                        ? ` • ${detail.classTeacher.designation}`
                        : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/15 text-xs text-amber-900 dark:text-amber-200">
                  No Class Teacher assigned yet. Open the Class Teacher tab to designate one.
                </div>
              )}

              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-muted-foreground">Overall Teaching Readiness</span>
                  <span>{detail.completionPercent}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-[#063F40] dark:bg-[#E7B76A] transition-all"
                    style={{ width: `${detail.completionPercent}%` }}
                  />
                </div>
              </div>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: STUDENTS */}
        <TabsContent value="students" className="space-y-4">
          <Card className="p-4 rounded-2xl border-border bg-card flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={studentSearch}
                onChange={(e) => {
                  setStudentSearch(e.target.value);
                  setStudentPage(1);
                }}
                placeholder="Search by student name, admission no, or roll no..."
                className="pl-9 rounded-xl"
              />
            </div>
            <div className="text-xs text-muted-foreground font-semibold flex items-center gap-2">
              {isFetchingStudents && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                Showing {studentsData?.meta.total ?? detail.studentCount} enrolled student(s)
              </span>
            </div>
          </Card>

          <Card className="rounded-2xl border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-4">Roll Number</th>
                    <th className="py-3 px-4">Admission No</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoadingStudents ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-muted-foreground">
                        Loading enrolled students...
                      </td>
                    </tr>
                  ) : !studentsData || studentsData.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-muted-foreground">
                        No enrolled students found for this section.
                      </td>
                    </tr>
                  ) : (
                    studentsData.items.map((st) => (
                      <tr
                        key={st.enrollmentId}
                        onClick={() => navigate(`/app/students/${st.studentId}`)}
                        className="hover:bg-muted/40 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-[#063F40]/10 text-[#063F40] dark:bg-[#E7B76A]/20 dark:text-[#E7B76A] flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
                              {st.avatarUrl ? (
                                <img
                                  src={st.avatarUrl}
                                  alt={st.fullName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                st.fullName.slice(0, 2).toUpperCase()
                              )}
                            </div>
                            <span className="font-bold text-foreground">{st.fullName}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-muted-foreground">
                          {st.studentId.slice(0, 8).toUpperCase()}
                        </td>
                        <td className="py-3 px-4">
                          {st.rollNumber ? (
                            <span className="font-semibold">{st.rollNumber}</span>
                          ) : (
                            <span className="text-muted-foreground italic">Not assigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">{st.admissionNo}</td>
                        <td className="py-3 px-4">
                          <Badge variant="secondary" className="capitalize text-[10px] font-bold">
                            {st.enrollmentStatus}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/app/students/${st.studentId}`);
                            }}
                            className="rounded-xl text-xs font-bold"
                          >
                            View Profile
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {studentsData && studentsData.meta.totalPages > 1 && (
              <div className="p-4 border-t border-border flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Page {studentsData.meta.page} of {studentsData.meta.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={studentPage <= 1}
                    onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
                    className="rounded-xl"
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={studentPage >= studentsData.meta.totalPages}
                    onClick={() => setStudentPage((p) => p + 1)}
                    className="rounded-xl"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 3: SUBJECTS & TEACHERS */}
        <TabsContent value="subjects" className="space-y-4">
          <Card className="rounded-2xl border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Subject Code</th>
                    <th className="py-3 px-4">Assigned Teacher(s)</th>
                    <th className="py-3 px-4">Assignment Status</th>
                    {canManageAssignments && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {detail.subjects.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canManageAssignments ? 5 : 4}
                        className="py-10 text-center text-muted-foreground"
                      >
                        No subjects configured for {detail.gradeName} in {detail.academicYearName}.
                      </td>
                    </tr>
                  ) : (
                    detail.subjects.map((subj) => (
                      <tr key={subj.academicYearGradeSubjectId} className="align-top">
                        <td className="py-3.5 px-4 font-bold text-foreground">
                          <div>{subj.subjectName}</div>
                          <div className="text-[11px] font-normal text-muted-foreground capitalize">
                            {subj.subjectRequirement}
                            {subj.weeklyPeriods ? ` • ${subj.weeklyPeriods} periods/wk` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs">{subj.subjectCode}</td>
                        <td className="py-3.5 px-4">
                          {subj.teachers.length === 0 ? (
                            <span className="text-muted-foreground italic">Not assigned</span>
                          ) : (
                            <div className="space-y-2">
                              {subj.teachers.map((t) => (
                                <div
                                  key={t.facultyAssignmentId}
                                  className="flex items-center justify-between gap-2 p-2 rounded-xl bg-muted/40 border border-border/60"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs text-foreground truncate">
                                      {t.fullName}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground">
                                      {t.employeeCode} • {t.assignmentRole.replace('_', ' ')} •{' '}
                                      {t.isActive ? 'Active' : 'Inactive'}
                                    </div>
                                  </div>
                                  {canManageAssignments && (
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      aria-label={`Remove ${t.fullName}`}
                                      onClick={() =>
                                        setRemoveSubjectAssignment({
                                          facultyAssignmentId: t.facultyAssignmentId,
                                          teacherName: t.fullName,
                                          subjectName: subj.subjectName,
                                        })
                                      }
                                      className="h-7 w-7 text-destructive hover:bg-destructive/10 rounded-lg shrink-0"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {subj.isAssigned ? (
                            <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-200 text-[10px] font-bold">
                              Assigned
                            </Badge>
                          ) : (
                            <Badge className="bg-red-100 text-red-900 border border-red-300 dark:bg-red-950/40 dark:text-red-200 text-[10px] font-bold">
                              Unassigned
                            </Badge>
                          )}
                        </td>
                        {canManageAssignments && (
                          <td className="py-3.5 px-4 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSubjectDialogTarget(subj);
                                setSelectedSubjectTeacherId('');
                                setSelectedAssignmentRole('primary');
                              }}
                              className="rounded-xl text-xs gap-1 font-bold"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Assign Teacher</span>
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* TAB 4: CLASS TEACHER */}
        <TabsContent value="class-teacher" className="space-y-4">
          <Card className="p-6 rounded-2xl border-border bg-card space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-foreground">
                  Designated Class Teacher
                </h2>
                <p className="text-xs text-muted-foreground">
                  Overall section coordinator for {detail.gradeName} – Section {detail.sectionName},
                  distinct from individual subject teachers.
                </p>
              </div>
              {canManageAssignments && (
                <div className="flex items-center gap-2">
                  {detail.classTeacher && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setRemoveCtConfirmOpen(true)}
                      className="rounded-xl text-xs text-destructive border-destructive/30"
                    >
                      Remove Assignment
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setSelectedClassTeacherId(detail.classTeacher?.staffId || '');
                      setClassTeacherDialogOpen(true);
                    }}
                    className="rounded-xl text-xs font-bold gap-1.5 bg-[#063F40] hover:bg-[#042A2B] text-white"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>
                      {detail.classTeacher ? 'Replace Class Teacher' : 'Assign Class Teacher'}
                    </span>
                  </Button>
                </div>
              )}
            </div>

            {detail.classTeacher ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-5 rounded-2xl bg-muted/40 border border-border">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-[#063F40] text-white flex items-center justify-center font-extrabold text-lg shrink-0 overflow-hidden">
                    {detail.classTeacher.avatarUrl ? (
                      <img
                        src={detail.classTeacher.avatarUrl}
                        alt={detail.classTeacher.fullName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      detail.classTeacher.fullName.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-extrabold text-foreground">
                        {detail.classTeacher.fullName}
                      </h3>
                      <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 text-[10px]">
                        {detail.classTeacher.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Employee ID: <strong>{detail.classTeacher.employeeCode}</strong>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {detail.classTeacher.designation || 'Faculty'}
                      {detail.classTeacher.department ? ` • ${detail.classTeacher.department}` : ''}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-muted-foreground">Assigned Classroom: </span>
                    <strong className="text-foreground">
                      {detail.gradeName} – Section {detail.sectionName} ({detail.academicYearName})
                    </strong>
                  </div>
                  {detail.classTeacher.email && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Mail className="w-3.5 h-3.5" />
                      <span>{detail.classTeacher.email}</span>
                    </div>
                  )}
                  {detail.classTeacher.phone && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Phone className="w-3.5 h-3.5" />
                      <span>{detail.classTeacher.phone}</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-8 rounded-2xl border border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/15 text-center space-y-2">
                <AlertTriangle className="w-7 h-7 text-amber-700 dark:text-amber-300 mx-auto" />
                <h3 className="text-sm font-extrabold text-foreground">
                  No Class Teacher Designated
                </h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  This section does not currently have a Class Teacher assigned. Subject teacher
                  assignments do not automatically designate a Class Teacher.
                </p>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 5: TEACHING ASSIGNMENT SUMMARY */}
        <TabsContent value="summary" className="space-y-4">
          <Card className="rounded-2xl border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-4">Subject / Responsibility</th>
                    <th className="py-3 px-4">Teacher</th>
                    <th className="py-3 px-4">Assignment Type</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {detail.teachingSummary.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-muted-foreground">
                        No teaching assignments recorded for this section yet.
                      </td>
                    </tr>
                  ) : (
                    detail.teachingSummary.map((row) => (
                      <tr key={row.id}>
                        <td className="py-3 px-4 font-bold text-foreground">
                          {row.subjectName}
                          {row.subjectCode ? (
                            <span className="ml-2 font-mono text-xs text-muted-foreground">
                              ({row.subjectCode})
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{row.teacherName}</div>
                          {row.employeeCode && (
                            <div className="text-[11px] text-muted-foreground">
                              {row.employeeCode}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={row.assignmentType === 'Class Teacher' ? 'default' : 'outline'}
                            className="text-[10px] font-bold"
                          >
                            {row.assignmentType}
                          </Badge>
                        </td>
                        <td className="py-3 px-4">
                          <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 text-[10px] font-bold">
                            {row.status}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog: Assign / Replace Class Teacher */}
      <Dialog open={classTeacherDialogOpen} onOpenChange={setClassTeacherDialogOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {detail.classTeacher ? 'Replace Class Teacher' : 'Assign Class Teacher'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select an active faculty member to serve as Class Teacher for {detail.gradeName} –
              Section {detail.sectionName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Input
              value={teacherSearch}
              onChange={(e) => setTeacherSearch(e.target.value)}
              placeholder="Search eligible teachers by name or employee code..."
              className="rounded-xl"
            />
            <Select value={selectedClassTeacherId} onValueChange={setSelectedClassTeacherId}>
              <SelectTrigger className="rounded-xl">
                <SelectValue
                  placeholder={isFetchingTeachers ? 'Loading teachers...' : 'Select a teacher'}
                />
              </SelectTrigger>
              <SelectContent>
                {eligibleTeachers.map((t) => (
                  <SelectItem key={t.staff_id} value={t.staff_id}>
                    {t.full_name} ({t.employee_code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setClassTeacherDialogOpen(false)}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isSavingClassTeacher || !selectedClassTeacherId}
              onClick={handleSaveClassTeacher}
              className="rounded-xl bg-[#063F40] hover:bg-[#042A2B] text-white font-bold gap-2"
            >
              {isSavingClassTeacher && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirm Assignment</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Confirm Remove Class Teacher */}
      <Dialog open={removeCtConfirmOpen} onOpenChange={setRemoveCtConfirmOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>Remove Class Teacher Assignment?</DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to remove <strong>{detail.classTeacher?.fullName}</strong> as
              Class Teacher for {detail.gradeName} – Section {detail.sectionName}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRemoveCtConfirmOpen(false)}
              className="rounded-xl"
            >
              Keep Assignment
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isSavingClassTeacher}
              onClick={handleRemoveClassTeacher}
              className="rounded-xl"
            >
              Remove Class Teacher
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Assign Subject Teacher */}
      <Dialog
        open={Boolean(subjectDialogTarget)}
        onOpenChange={(open) => !open && setSubjectDialogTarget(null)}
      >
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>Assign Teacher to {subjectDialogTarget?.subjectName}</DialogTitle>
            <DialogDescription className="text-xs">
              Creates an active subject-faculty assignment for {detail.gradeName} – Section{' '}
              {detail.sectionName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Input
              value={teacherSearch}
              onChange={(e) => setTeacherSearch(e.target.value)}
              placeholder="Search eligible teachers..."
              className="rounded-xl"
            />
            <Select value={selectedSubjectTeacherId} onValueChange={setSelectedSubjectTeacherId}>
              <SelectTrigger className="rounded-xl">
                <SelectValue
                  placeholder={isFetchingTeachers ? 'Loading teachers...' : 'Select a teacher'}
                />
              </SelectTrigger>
              <SelectContent>
                {eligibleTeachers.map((t) => (
                  <SelectItem key={t.staff_id} value={t.staff_id}>
                    {t.full_name} ({t.employee_code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={selectedAssignmentRole}
              onValueChange={(v) => setSelectedAssignmentRole(v as any)}
            >
              <SelectTrigger className="rounded-xl">
                <SelectValue placeholder="Assignment Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="primary">Primary Teacher</SelectItem>
                <SelectItem value="co_teacher">Co-Teacher</SelectItem>
                <SelectItem value="lab_assistant">Lab Assistant</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSubjectDialogTarget(null)}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isSavingSubjectTeacher || !selectedSubjectTeacherId}
              onClick={handleSaveSubjectTeacher}
              className="rounded-xl bg-[#063F40] hover:bg-[#042A2B] text-white font-bold gap-2"
            >
              {isSavingSubjectTeacher && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Assign Teacher</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Confirm Remove Subject Teacher */}
      <Dialog
        open={Boolean(removeSubjectAssignment)}
        onOpenChange={(open) => !open && setRemoveSubjectAssignment(null)}
      >
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>Remove Subject Teacher?</DialogTitle>
            <DialogDescription className="text-xs">
              Remove <strong>{removeSubjectAssignment?.teacherName}</strong> from{' '}
              <strong>{removeSubjectAssignment?.subjectName}</strong> in {detail.gradeName} –
              Section {detail.sectionName}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRemoveSubjectAssignment(null)}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isRemovingSubjectTeacher}
              onClick={handleConfirmRemoveSubjectTeacher}
              className="rounded-xl"
            >
              Remove Assignment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
};

export default ClassroomDetailPage;
