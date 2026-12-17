import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  FolderCheck,
  GraduationCap,
  Library,
  Mail,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Clock,
  Award,
  Layers,
  Pencil,
  Upload,
  Eye,
  FileCheck2,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { PageContainer, PageHeader, SectionHeader } from '@/components/layout/PageLayout';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getInitials } from '@/lib/utils';
import {
  useGetParentChildProfileQuery,
  useUpdateParentChildProfileMutation,
  useGetParentChildDocumentsQuery,
  useUploadParentChildDocumentMutation,
  useLazyGetParentChildDocumentSignedUrlQuery,
} from '@/shared/api/parentPortal.api';
import { useParentSelectedChild } from '../hooks/useParentSelectedChild';
import {
  ParentErrorState,
  ParentLoadingSkeleton,
  ParentNoChildrenState,
} from '../components/ParentStates';
import {
  DocumentPreviewDialog,
  DocumentPreviewItem,
} from '@/modules/admission/components/document/DocumentPreviewDialog';

export const ParentChildrenPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    children,
    selectedChildId,
    selectChild,
    isLoading: isListLoading,
    isError: isListError,
    refetch: refetchList,
  } = useParentSelectedChild();

  const {
    data: profileData,
    isLoading: isProfileLoading,
    isError: isProfileError,
    refetch: refetchProfile,
  } = useGetParentChildProfileQuery(selectedChildId || '', {
    skip: !selectedChildId,
  });

  const { data: docsData, isLoading: isDocsLoading } = useGetParentChildDocumentsQuery(
    selectedChildId || '',
    { skip: !selectedChildId },
  );
  const [updateChildProfile, { isLoading: isSavingProfile }] =
    useUpdateParentChildProfileMutation();
  const [uploadChildDocument, { isLoading: isUploadingDoc }] =
    useUploadParentChildDocumentMutation();
  const [fetchDocSignedUrl] = useLazyGetParentChildDocumentSignedUrlQuery();

  const [editingProfile, setEditingProfile] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DocumentPreviewItem | null>(null);
  const [profileForm, setProfileForm] = useState({
    first_name: '',
    last_name: '',
    dob: '',
    gender: '',
    nationality: '',
    parent_email: '',
    parent_occupation: '',
    previous_school_name: '',
    previous_school_board: '',
    previous_grade: '',
    previous_school_year: '',
  });
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [actionMsg, setActionMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );
  const [uploadingTypeId, setUploadingTypeId] = useState<string | null>(null);

  useEffect(() => {
    const c = profileData?.child;
    if (!c) return;
    setProfileForm({
      first_name: c.first_name || '',
      last_name: c.last_name || '',
      dob: c.dob ? String(c.dob).slice(0, 10) : '',
      gender: c.gender || '',
      nationality: c.nationality || '',
      parent_email: c.guardian?.email || '',
      parent_occupation: c.guardian?.occupation || '',
      previous_school_name: c.previous_school?.previous_school_name || '',
      previous_school_board: c.previous_school?.previous_school_board || '',
      previous_grade: c.previous_school?.previous_grade || '',
      previous_school_year: c.previous_school?.previous_school_year || '',
    });
    setProfileErrors({});
  }, [profileData]);

  const handleSaveChildProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChildId) return;
    const errs: Record<string, string> = {};
    if (!profileForm.first_name.trim()) {
      errs.first_name = 'First name is required.';
    }
    if (profileForm.dob) {
      const d = new Date(profileForm.dob);
      if (Number.isNaN(d.getTime()) || d > new Date()) {
        errs.dob = 'Date of birth must be a valid date in the past.';
      }
    }
    if (
      profileForm.parent_email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileForm.parent_email.trim())
    ) {
      errs.parent_email = 'Enter a valid email address.';
    }
    if (
      (profileForm.previous_school_board.trim() ||
        profileForm.previous_grade.trim() ||
        profileForm.previous_school_year.trim()) &&
      !profileForm.previous_school_name.trim()
    ) {
      errs.previous_school_name =
        'Previous school name is required when previous board, grade, or year is entered.';
    }
    setProfileErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setActionMsg(null);
    try {
      await updateChildProfile({
        childId: selectedChildId,
        data: {
          first_name: profileForm.first_name.trim(),
          last_name: profileForm.last_name.trim() || null,
          dob: profileForm.dob || null,
          gender: profileForm.gender || null,
          nationality: profileForm.nationality.trim() || null,
          parent_email: profileForm.parent_email.trim() || null,
          parent_occupation: profileForm.parent_occupation.trim() || null,
          previous_school_name: profileForm.previous_school_name.trim() || null,
          previous_school_board: profileForm.previous_school_board.trim() || null,
          previous_grade: profileForm.previous_grade.trim() || null,
          previous_school_year: profileForm.previous_school_year.trim() || null,
        },
      }).unwrap();
      setEditingProfile(false);
      setActionMsg({ type: 'success', text: 'Student & guardian details updated.' });
    } catch (err: any) {
      setActionMsg({
        type: 'error',
        text: err?.data?.error?.message || err?.data?.message || 'Failed to save profile details.',
      });
    }
  };

  const handleUploadDoc = async (documentTypeId: string, file?: File) => {
    if (!selectedChildId || !file) return;
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setActionMsg({
        type: 'error',
        text: 'Unsupported file type. Please upload PDF, JPG, PNG, or WEBP.',
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setActionMsg({ type: 'error', text: 'File size must not exceed 10 MB.' });
      return;
    }
    setUploadingTypeId(documentTypeId);
    setActionMsg(null);
    try {
      await uploadChildDocument({ childId: selectedChildId, documentTypeId, file }).unwrap();
      setActionMsg({
        type: 'success',
        text: `Uploaded "${file.name}". Status: Pending Verification.`,
      });
    } catch (err: any) {
      setActionMsg({
        type: 'error',
        text: err?.data?.error?.message || err?.data?.message || 'Failed to upload document.',
      });
    } finally {
      setUploadingTypeId(null);
    }
  };

  const handleViewDoc = async (documentId: string) => {
    if (!selectedChildId) return;
    try {
      const res = await fetchDocSignedUrl({ childId: selectedChildId, documentId }).unwrap();
      if (res?.signed_url) {
        window.open(res.signed_url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setActionMsg({ type: 'error', text: 'Failed to open document preview link.' });
    }
  };

  if (isListLoading) {
    return (
      <PageContainer data-testid="parent-children-page">
        <ParentLoadingSkeleton />
      </PageContainer>
    );
  }

  if (isListError) {
    return (
      <PageContainer data-testid="parent-children-page">
        <ParentErrorState onRetry={refetchList} />
      </PageContainer>
    );
  }

  const child =
    profileData?.child || children.find((c) => c.student_id === selectedChildId) || null;
  const org = profileData?.organization || null;
  const enr = child?.current_enrollment || null;

  return (
    <PageContainer data-testid="parent-children-page">
      <PageHeader
        title="My Children"
        description="Manage student profiles, class placements, class teachers, faculty assignments, and enrollment history."
        badge={
          <Badge variant="info" className="text-[10px] font-bold uppercase tracking-wider">
            Student Profiles ({children.length})
          </Badge>
        }
      />

      {children.length === 0 ? (
        <ParentNoChildrenState
          action={
            <Button onClick={() => navigate('/app/admissions/my')}>Go to Admissions Desk</Button>
          }
        />
      ) : (
        <>
          {isProfileLoading && !profileData ? (
            <ParentLoadingSkeleton cards={2} />
          ) : isProfileError ? (
            <ParentErrorState onRetry={refetchProfile} />
          ) : child ? (
            <div className="space-y-6">
              {/* Hero Profile Card */}
              <Card className="p-6 rounded-3xl border-border bg-card shadow-xs">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="flex items-start sm:items-center gap-4">
                    <Avatar className="w-16 h-16 border-2 border-primary/20 shadow-sm shrink-0">
                      {(child.photo_url ||
                        (child as any)?.avatar_url ||
                        (child as any)?.avatarUrl ||
                        (child as any)?.profileImage?.url) && (
                        <AvatarImage
                          src={
                            child.photo_url ||
                            (child as any)?.avatar_url ||
                            (child as any)?.avatarUrl ||
                            (child as any)?.profileImage?.url
                          }
                          alt={child.full_name}
                        />
                      )}
                      <AvatarFallback className="bg-primary/10 text-primary text-lg font-black">
                        {getInitials(child.full_name)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl sm:text-2xl font-extrabold text-foreground">
                          {child.full_name}
                        </h2>
                        <Badge
                          variant={child.status === 'active' ? 'default' : 'secondary'}
                          className="capitalize text-[11px]"
                        >
                          {child.status}
                        </Badge>
                        {child.is_primary_contact && (
                          <Badge variant="outline" className="text-[10px] gap-1">
                            <ShieldCheck className="w-3 h-3 text-emerald-600" />
                            Primary Guardian Contact
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {child.admission_no && (
                          <span>
                            <strong className="text-foreground">Admission No:</strong>{' '}
                            {child.admission_no}
                          </span>
                        )}
                        {org?.org_name && (
                          <span>
                            <strong className="text-foreground">School:</strong> {org.org_name}
                          </span>
                        )}
                        {child.board_affiliation && (
                          <span>
                            <strong className="text-foreground">Board:</strong>{' '}
                            {child.board_affiliation}
                          </span>
                        )}
                        {child.relationship && (
                          <span className="capitalize">
                            <strong className="text-foreground">Relation:</strong>{' '}
                            {child.relationship}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        navigate(
                          `/app/parent/timetable?childId=${encodeURIComponent(child.student_id)}`,
                        )
                      }
                      className="gap-1.5"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Timetable</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        navigate(
                          `/app/parent/subjects?childId=${encodeURIComponent(child.student_id)}`,
                        )
                      }
                      className="gap-1.5"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Subjects</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        navigate(
                          `/app/parent/documents?studentId=${encodeURIComponent(child.student_id)}${
                            child.application_id
                              ? `&applicationId=${encodeURIComponent(child.application_id)}`
                              : ''
                          }`,
                        )
                      }
                      className="gap-1.5"
                    >
                      <FolderCheck className="w-3.5 h-3.5" />
                      <span>Documents</span>
                    </Button>
                  </div>
                </div>
              </Card>

              {/* Current Placement + Class Teacher + Quick Academic Info */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="p-6 rounded-2xl border-border bg-card space-y-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-foreground">
                    <GraduationCap className="w-4 h-4 text-primary" />
                    <span>Current Academic Placement</span>
                  </div>
                  {enr ? (
                    <dl className="space-y-2.5 text-xs">
                      <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                        <dt className="text-muted-foreground">Academic Year</dt>
                        <dd className="font-bold text-foreground">{enr.academic_year_name}</dd>
                      </div>
                      <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                        <dt className="text-muted-foreground">Grade</dt>
                        <dd className="font-bold text-foreground">
                          {enr.grade_name} ({enr.grade_code})
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                        <dt className="text-muted-foreground">Section</dt>
                        <dd className="font-bold text-foreground">
                          {enr.section_name || 'Pending Assignment'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2 border-b border-border/50 pb-2">
                        <dt className="text-muted-foreground">Roll Number</dt>
                        <dd className="font-bold text-foreground">{enr.roll_number || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Homeroom</dt>
                        <dd className="font-bold text-foreground">{enr.section_room_no || '—'}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No active enrollment record found for this academic year.
                    </p>
                  )}
                </Card>

                <Card className="p-6 rounded-2xl border-border bg-card space-y-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-foreground">
                    <UserCheck className="w-4 h-4 text-emerald-600" />
                    <span>Class Teacher</span>
                  </div>
                  {enr?.class_teacher ? (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60 space-y-1">
                        <div className="text-sm font-bold text-foreground">
                          {enr.class_teacher.name}
                        </div>
                        {enr.class_teacher.designation && (
                          <div className="text-xs text-muted-foreground">
                            {enr.class_teacher.designation}
                          </div>
                        )}
                        {enr.class_teacher.email && (
                          <div className="text-xs text-primary flex items-center gap-1.5 pt-1">
                            <Mail className="w-3.5 h-3.5" />
                            <span>{enr.class_teacher.email}</span>
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Assigned primary mentor for {enr.grade_name}{' '}
                        {enr.section_name ? `Section ${enr.section_name}` : ''}.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Class teacher information is not yet assigned for this section.
                    </p>
                  )}
                </Card>

                <Card className="p-6 rounded-2xl border-border bg-card space-y-4">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-foreground">
                    <Layers className="w-4 h-4 text-indigo-600" />
                    <span>Student Details & Shortcuts</span>
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 border-b border-border/50 pb-1.5">
                      <dt className="text-muted-foreground">Subjects Offered</dt>
                      <dd className="font-bold text-foreground">{child.subjects_count ?? 0}</dd>
                    </div>
                    {child.gender && (
                      <div className="flex justify-between gap-2 border-b border-border/50 pb-1.5">
                        <dt className="text-muted-foreground">Gender</dt>
                        <dd className="font-bold text-foreground capitalize">{child.gender}</dd>
                      </div>
                    )}
                    {child.blood_group && (
                      <div className="flex justify-between gap-2 border-b border-border/50 pb-1.5">
                        <dt className="text-muted-foreground">Blood Group</dt>
                        <dd className="font-bold text-foreground">{child.blood_group}</dd>
                      </div>
                    )}
                    {child.dob && (
                      <div className="flex justify-between gap-2 border-b border-border/50 pb-1.5">
                        <dt className="text-muted-foreground">Date of Birth</dt>
                        <dd className="font-bold text-foreground">
                          {new Date(child.dob).toLocaleDateString()}
                        </dd>
                      </div>
                    )}
                  </dl>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs justify-start gap-1.5"
                      onClick={() =>
                        navigate(
                          `/app/parent/learning-resources?childId=${encodeURIComponent(child.student_id)}`,
                        )
                      }
                    >
                      <Library className="w-3.5 h-3.5" />
                      <span>Resources</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs justify-start gap-1.5"
                      onClick={() =>
                        navigate(
                          `/app/parent/academic-progress?childId=${encodeURIComponent(child.student_id)}`,
                        )
                      }
                    >
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>Progress</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs justify-start gap-1.5 col-span-2"
                      onClick={() =>
                        navigate(
                          `/app/parent/academic-calendar?childId=${encodeURIComponent(child.student_id)}`,
                        )
                      }
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>Academic Calendar & Events</span>
                    </Button>
                  </div>
                </Card>
              </div>

              {/* Subject Teachers List */}
              <div className="space-y-3">
                <SectionHeader
                  title="Subject Faculty"
                  description="Assigned subject teachers for this child's current section."
                />
                {child.subject_teachers && child.subject_teachers.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {child.subject_teachers.map((t: any) => (
                      <Card
                        key={t.faculty_assignment_id}
                        className="p-4 rounded-2xl border-border bg-card space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary" className="text-[10px] font-bold">
                            {t.subject_name} ({t.subject_code})
                          </Badge>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {t.assignment_role}
                          </Badge>
                        </div>
                        <div className="text-sm font-bold text-foreground">{t.teacher_name}</div>
                        {t.designation_name && (
                          <div className="text-xs text-muted-foreground">{t.designation_name}</div>
                        )}
                        {t.teacher_email && (
                          <div className="text-xs text-primary flex items-center gap-1 truncate">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="truncate">{t.teacher_email}</span>
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                ) : (
                  <Card className="p-6 rounded-2xl border-border bg-card text-xs text-muted-foreground">
                    Subject faculty assignments have not been configured for this section yet.
                  </Card>
                )}
              </div>

              {/* Enrollment History */}
              {child.enrollment_history && child.enrollment_history.length > 0 && (
                <div className="space-y-3">
                  <SectionHeader
                    title="Enrollment History"
                    description="Academic year placements and section transfers recorded for this student."
                  />
                  <Card className="overflow-hidden rounded-2xl border-border bg-card">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-muted/50 border-b border-border text-muted-foreground">
                          <tr>
                            <th className="p-3 font-bold">Academic Year</th>
                            <th className="p-3 font-bold">Grade & Section</th>
                            <th className="p-3 font-bold">Roll No</th>
                            <th className="p-3 font-bold">Enrolled On</th>
                            <th className="p-3 font-bold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {child.enrollment_history.map((item: any) => (
                            <tr key={item.enrollment_id}>
                              <td className="p-3 font-semibold text-foreground">
                                {item.academic_year_name}
                              </td>
                              <td className="p-3">
                                {item.grade_name}
                                {item.section_name ? ` • Sec ${item.section_name}` : ''}
                              </td>
                              <td className="p-3">{item.roll_number || '—'}</td>
                              <td className="p-3">
                                {item.enrollment_date
                                  ? new Date(item.enrollment_date).toLocaleDateString()
                                  : '—'}
                              </td>
                              <td className="p-3">
                                <Badge
                                  variant={
                                    item.enrollment_status === 'active' ? 'default' : 'secondary'
                                  }
                                  className="capitalize text-[10px]"
                                >
                                  <Award className="w-3 h-3 mr-1" />
                                  {item.enrollment_status}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </div>
              )}

              {actionMsg && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                    actionMsg.type === 'error'
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {actionMsg.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>{actionMsg.text}</span>
                </div>
              )}

              {/* Student & Guardian Information (NEW-001) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <SectionHeader
                    title="Student & Guardian Information"
                    description="Mandatory fields are marked with *. Optional fields can remain blank."
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant={editingProfile ? 'outline' : 'default'}
                    onClick={() => setEditingProfile((v) => !v)}
                  >
                    <Pencil className="w-3.5 h-3.5 mr-1.5" />
                    {editingProfile ? 'Cancel Edit' : 'Update Information'}
                  </Button>
                </div>

                {editingProfile && (
                  <Card className="p-5 rounded-2xl border-border bg-card">
                    <form onSubmit={handleSaveChildProfile} noValidate className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            First Name <span className="text-red-600">*</span>
                          </label>
                          <Input
                            value={profileForm.first_name}
                            onChange={(e) =>
                              setProfileForm((p) => ({ ...p, first_name: e.target.value }))
                            }
                          />
                          {profileErrors.first_name && (
                            <p className="text-[11px] text-red-600">{profileErrors.first_name}</p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Last Name{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            value={profileForm.last_name}
                            onChange={(e) =>
                              setProfileForm((p) => ({ ...p, last_name: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Date of Birth{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            type="date"
                            value={profileForm.dob}
                            onChange={(e) => setProfileForm((p) => ({ ...p, dob: e.target.value }))}
                          />
                          {profileErrors.dob && (
                            <p className="text-[11px] text-red-600">{profileErrors.dob}</p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Gender{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <select
                            value={profileForm.gender}
                            onChange={(e) =>
                              setProfileForm((p) => ({ ...p, gender: e.target.value }))
                            }
                            className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-sm"
                          >
                            <option value="">Not specified</option>
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Nationality{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            value={profileForm.nationality}
                            onChange={(e) =>
                              setProfileForm((p) => ({ ...p, nationality: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Guardian Email{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            type="email"
                            value={profileForm.parent_email}
                            onChange={(e) =>
                              setProfileForm((p) => ({ ...p, parent_email: e.target.value }))
                            }
                          />
                          {profileErrors.parent_email && (
                            <p className="text-[11px] text-red-600">{profileErrors.parent_email}</p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Guardian Occupation{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            value={profileForm.parent_occupation}
                            onChange={(e) =>
                              setProfileForm((p) => ({ ...p, parent_occupation: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Previous School Name{' '}
                            <span className="text-muted-foreground font-normal">
                              (Required if board/grade/year entered)
                            </span>
                          </label>
                          <Input
                            value={profileForm.previous_school_name}
                            onChange={(e) =>
                              setProfileForm((p) => ({
                                ...p,
                                previous_school_name: e.target.value,
                              }))
                            }
                          />
                          {profileErrors.previous_school_name && (
                            <p className="text-[11px] text-red-600">
                              {profileErrors.previous_school_name}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Previous Board{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            value={profileForm.previous_school_board}
                            onChange={(e) =>
                              setProfileForm((p) => ({
                                ...p,
                                previous_school_board: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Previous Grade{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            value={profileForm.previous_grade}
                            onChange={(e) =>
                              setProfileForm((p) => ({ ...p, previous_grade: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold">
                            Previous Academic Year{' '}
                            <span className="text-muted-foreground font-normal">(Optional)</span>
                          </label>
                          <Input
                            value={profileForm.previous_school_year}
                            onChange={(e) =>
                              setProfileForm((p) => ({
                                ...p,
                                previous_school_year: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingProfile(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" disabled={isSavingProfile}>
                          {isSavingProfile ? 'Saving...' : 'Save Changes'}
                        </Button>
                      </div>
                    </form>
                  </Card>
                )}
              </div>

              {/* Student Documents & Verification (NEW-002) */}
              <div className="space-y-3">
                <SectionHeader
                  title="Student Documents & Verification"
                  description="Upload required documents and track staff verification status."
                />
                {docsData && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <Card className="p-3">
                      <div className="text-[10px] font-bold uppercase text-muted-foreground">
                        Required
                      </div>
                      <div className="text-lg font-extrabold">
                        {docsData.completion.total_required}
                      </div>
                    </Card>
                    <Card className="p-3">
                      <div className="text-[10px] font-bold uppercase text-muted-foreground">
                        Uploaded
                      </div>
                      <div className="text-lg font-extrabold text-indigo-600">
                        {docsData.completion.uploaded_required}
                      </div>
                    </Card>
                    <Card className="p-3">
                      <div className="text-[10px] font-bold uppercase text-muted-foreground">
                        Verified
                      </div>
                      <div className="text-lg font-extrabold text-emerald-600">
                        {docsData.completion.verified_required}
                      </div>
                    </Card>
                    <Card className="p-3">
                      <div className="text-[10px] font-bold uppercase text-muted-foreground">
                        Rejected
                      </div>
                      <div className="text-lg font-extrabold text-red-600">
                        {docsData.completion.rejected_required}
                      </div>
                    </Card>
                    <Card className="p-3">
                      <div className="text-[10px] font-bold uppercase text-muted-foreground">
                        Outstanding
                      </div>
                      <div className="text-lg font-extrabold text-amber-600">
                        {docsData.completion.outstanding_required}
                      </div>
                    </Card>
                  </div>
                )}

                <Card className="rounded-2xl border-border bg-card overflow-hidden">
                  {isDocsLoading ? (
                    <div className="p-6 text-xs text-muted-foreground">
                      Loading student documents...
                    </div>
                  ) : !docsData || docsData.documents.length === 0 ? (
                    <div className="p-6 text-xs text-muted-foreground">
                      No document requirements configured for your institution yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-border/60">
                      {docsData.documents.map((doc) => (
                        <div
                          key={doc.document_type_id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <FileCheck2 className="w-4 h-4 text-primary" />
                              <span className="font-bold text-sm">{doc.document_name}</span>
                              <Badge
                                variant={doc.is_mandatory ? 'default' : 'outline'}
                                className="text-[10px]"
                              >
                                {doc.is_mandatory ? 'Mandatory' : 'Optional'}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={`text-[10px] ${
                                  doc.verify_status === 'verified'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : doc.verify_status === 'rejected'
                                      ? 'bg-red-50 text-red-700 border-red-200'
                                      : doc.verify_status === 'pending'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                                        : 'bg-muted text-muted-foreground'
                                }`}
                              >
                                {doc.status_label}
                              </Badge>
                            </div>
                            {doc.description && (
                              <p className="text-xs text-muted-foreground">{doc.description}</p>
                            )}
                            {doc.original_file_name && (
                              <div className="text-xs text-muted-foreground">
                                File: <span className="font-medium">{doc.original_file_name}</span>
                                {doc.uploaded_at
                                  ? ` · Uploaded ${new Date(doc.uploaded_at).toLocaleDateString()}`
                                  : ''}
                              </div>
                            )}
                            {doc.verify_status === 'rejected' && doc.verification_remarks && (
                              <div className="text-xs text-red-600 font-medium">
                                Rejection reason: {doc.verification_remarks}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {doc.document_id && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  if (child.application_id) {
                                    setPreviewDoc({
                                      document_id: doc.document_id!,
                                      application_id: child.application_id,
                                      student_name: child.full_name,
                                      document_name: doc.document_name,
                                      original_file_name: doc.original_file_name,
                                      verify_status: doc.verify_status,
                                      verification_remarks: doc.verification_remarks,
                                      uploaded_at: doc.uploaded_at || undefined,
                                      is_mandatory: doc.is_mandatory,
                                    });
                                  } else {
                                    handleViewDoc(doc.document_id!);
                                  }
                                }}
                              >
                                <Eye className="w-3.5 h-3.5 mr-1" />
                                Preview
                              </Button>
                            )}
                            {doc.verify_status !== 'verified' && (
                              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold cursor-pointer hover:opacity-90">
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingTypeId === doc.document_type_id && isUploadingDoc
                                  ? 'Uploading...'
                                  : doc.document_id
                                    ? 'Replace'
                                    : 'Upload'}
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                                  className="hidden"
                                  disabled={isUploadingDoc}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleUploadDoc(doc.document_type_id, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          ) : null}
        </>
      )}
      <DocumentPreviewDialog
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
        document={previewDoc}
        showVerificationActions={false}
      />
    </PageContainer>
  );
};

export default ParentChildrenPage;
