import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  AcademicPageHeader,
  AcademicStatusBanner,
  getAcademicStatusBadgeClass,
} from '../components/AcademicPageHeader';
import {
  AcademicManagementService,
  AcademicYearItem,
  SubjectItem,
  extractAcademicApiError,
} from '../services/academic.service';

interface TeacherOption {
  staff_id: string;
  employee_code: string;
  full_name: string;
  email: string | null;
  designation_name: string | null;
  is_teaching_role: boolean;
  department_name: string | null;
  qualified_subject_ids: string[];
  verified_subject_ids: string[];
}

interface PendingBulkChange {
  kind: 'class_teacher' | 'subject_teacher';
  key: string;
  label: string;
  section_id: string;
  academic_year_grade_subject_id?: string;
  staff_id: string | null;
  teacher_name: string;
}

export const TeacherAllocationPage: React.FC = () => {
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>(() => {
    try {
      return sessionStorage.getItem('edulyfe:teacherAllocationYearId') || '';
    } catch {
      return '';
    }
  });
  const [selectedGradeId, setSelectedGradeId] = useState<string>('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'assigned' | 'pending' | 'conflict'>(
    'all',
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [teacherSearch, setTeacherSearch] = useState<string>('');

  const [matrix, setMatrix] = useState<any>(null);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [catalogSubjects, setCatalogSubjects] = useState<SubjectItem[]>([]);

  const [loading, setLoading] = useState<boolean>(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Bulk & map-subject controls
  const [bulkMode, setBulkMode] = useState<boolean>(false);
  const [pendingChanges, setPendingChanges] = useState<Record<string, PendingBulkChange>>({});
  const [confirmBulkOpen, setConfirmBulkOpen] = useState<boolean>(false);

  const [mappingGradeId, setMappingGradeId] = useState<string>('');
  const [mappingSubjectId, setMappingSubjectId] = useState<string>('');

  // View mode: Section-Centric | Teacher-Centric | Subject Configuration
  const [viewMode, setViewMode] = useState<'section' | 'teacher' | 'subjects'>('section');
  const [yearGrades, setYearGrades] = useState<any[]>([]);

  // Teacher-centric state
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [addAssignGradeId, setAddAssignGradeId] = useState<string>('');
  const [addAssignSectionId, setAddAssignSectionId] = useState<string>('');
  const [addAssignAygsId, setAddAssignAygsId] = useState<string>('');
  const [addAssignRole, setAddAssignRole] = useState<'primary' | 'co_teacher'>('primary');

  // Subject configuration state
  const [subjectConfigMode, setSubjectConfigMode] = useState<'apply' | 'copy'>('apply');
  const [selectedTargetGradeIds, setSelectedTargetGradeIds] = useState<string[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [sourceCopyGradeId, setSourceCopyGradeId] = useState<string>('');
  const [applyReplaceMode, setApplyReplaceMode] = useState<'add_missing' | 'replace'>(
    'add_missing',
  );
  const [confirmReplace, setConfirmReplace] = useState<boolean>(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const [yearsRes, teachersRes, subjectsRes] = await Promise.allSettled([
        AcademicManagementService.listAcademicYears({ limit: 50 }),
        AcademicManagementService.getEligibleTeachers(),
        AcademicManagementService.listSubjects({ is_active: true, limit: 100 }),
      ]);

      const yearList = yearsRes.status === 'fulfilled' ? yearsRes.value.items || [] : [];
      setYears(yearList);
      setTeachers(teachersRes.status === 'fulfilled' ? teachersRes.value : []);
      setCatalogSubjects(subjectsRes.status === 'fulfilled' ? subjectsRes.value.items || [] : []);

      if (yearsRes.status === 'rejected') {
        setError(extractAcademicApiError(yearsRes.reason, 'Failed to load academic years'));
      } else if (teachersRes.status === 'rejected') {
        setError(extractAcademicApiError(teachersRes.reason, 'Failed to load eligible teachers'));
      } else if (subjectsRes.status === 'rejected') {
        setError(extractAcademicApiError(subjectsRes.reason, 'Failed to load subject catalog'));
      }

      if (yearList.length > 0) {
        const current = yearList.find((y) => y.status === 'teaching') || yearList[0];
        setSelectedYearId((prev) => {
          const next =
            prev && yearList.some((y) => y.academic_year_id === prev)
              ? prev
              : current.academic_year_id;
          try {
            sessionStorage.setItem('edulyfe:teacherAllocationYearId', next);
          } catch {}
          return next;
        });
      }
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to load academic setup metadata'));
    }
  }, []);

  const loadMatrix = useCallback(async () => {
    if (!selectedYearId) {
      setLoading(false);
      return;
    }
    const queryParams = {
      academic_year_id: selectedYearId,
      grade_id: selectedGradeId || undefined,
      section_id: selectedSectionId || undefined,
      subject_id: selectedSubjectId || undefined,
      staff_id: selectedTeacherFilter || undefined,
      status: statusFilter,
      search: searchQuery.trim() || undefined,
    };
    const cached = AcademicManagementService.getCachedFacultyAssignmentMatrix(queryParams);
    if (cached) {
      setMatrix(cached);
      setLoading(false);
      AcademicManagementService.listYearGrades(selectedYearId)
        .then((ygList) => setYearGrades(Array.isArray(ygList) ? ygList : []))
        .catch(() => {});
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, ygList] = await Promise.all([
        AcademicManagementService.getFacultyAssignmentMatrix(queryParams),
        AcademicManagementService.listYearGrades(selectedYearId).catch(() => []),
      ]);
      setMatrix(data);
      setYearGrades(Array.isArray(ygList) ? ygList : []);
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to load teacher allocation matrix'));
    } finally {
      setLoading(false);
    }
  }, [
    selectedYearId,
    selectedGradeId,
    selectedSectionId,
    selectedSubjectId,
    selectedTeacherFilter,
    statusFilter,
    searchQuery,
  ]);

  const handleManualRefresh = useCallback(async () => {
    AcademicManagementService.clearCache([
      'years',
      'eligibleTeachers',
      'subjects',
      'facultyMatrix',
    ]);
    await Promise.all([loadBootstrap(), loadMatrix()]);
  }, [loadBootstrap, loadMatrix]);

  useEffect(() => {
    try {
      if (selectedYearId) {
        sessionStorage.setItem('edulyfe:teacherAllocationYearId', selectedYearId);
      }
    } catch {}
  }, [selectedYearId]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        t.full_name.toLowerCase().includes(q) ||
        t.employee_code.toLowerCase().includes(q) ||
        (t.designation_name || '').toLowerCase().includes(q),
    );
  }, [teachers, teacherSearch]);

  const uniqueGrades = useMemo(() => {
    const map = new Map<string, { grade_id: string; grade_name: string }>();
    for (const sec of matrix?.sections || []) {
      if (!map.has(sec.grade_id)) {
        map.set(sec.grade_id, { grade_id: sec.grade_id, grade_name: sec.grade_name });
      }
    }
    return Array.from(map.values());
  }, [matrix]);

  const uniqueSubjects = useMemo(() => {
    const map = new Map<string, { subject_id: string; subject_name: string }>();
    for (const sec of matrix?.sections || []) {
      for (const sub of sec.subjects || []) {
        if (!map.has(sub.subject_id)) {
          map.set(sub.subject_id, { subject_id: sub.subject_id, subject_name: sub.subject_name });
        }
      }
    }
    return Array.from(map.values());
  }, [matrix]);

  const findTeacherName = (staffId: string | null) => {
    if (!staffId) return 'Unassigned';
    return teachers.find((t) => t.staff_id === staffId)?.full_name || 'Selected Teacher';
  };

  const handleClassTeacherChange = async (sec: any, staffIdRaw: string) => {
    const staffId = staffIdRaw || null;
    if (bulkMode) {
      const key = `ct:${sec.section_id}`;
      setPendingChanges((prev) => ({
        ...prev,
        [key]: {
          kind: 'class_teacher',
          key,
          label: `${sec.grade_name} - ${sec.section_name} (Class Teacher)`,
          section_id: sec.section_id,
          staff_id: staffId,
          teacher_name: findTeacherName(staffId),
        },
      }));
      return;
    }

    if (!staffId && sec.class_teacher_id) {
      if (
        !window.confirm(
          `Remove class teacher assignment for ${sec.grade_name} - ${sec.section_name}?`,
        )
      ) {
        return;
      }
    }

    setSavingKey(`ct:${sec.section_id}`);
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.assignClassTeacher(sec.section_id, staffId);
      setSuccess(
        staffId
          ? `Class teacher updated for ${sec.grade_name} - ${sec.section_name}.`
          : `Class teacher removed for ${sec.grade_name} - ${sec.section_name}.`,
      );
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to update class teacher assignment'));
    } finally {
      setSavingKey(null);
    }
  };

  const handleSubjectTeacherChange = async (sec: any, sub: any, staffIdRaw: string) => {
    const staffId = staffIdRaw || null;
    if (bulkMode) {
      const key = `st:${sec.section_id}:${sub.academic_year_grade_subject_id}`;
      setPendingChanges((prev) => ({
        ...prev,
        [key]: {
          kind: 'subject_teacher',
          key,
          label: `${sec.grade_name} - ${sec.section_name} · ${sub.subject_name}`,
          section_id: sec.section_id,
          academic_year_grade_subject_id: sub.academic_year_grade_subject_id,
          staff_id: staffId,
          teacher_name: findTeacherName(staffId),
        },
      }));
      return;
    }

    setSavingKey(`st:${sec.section_id}:${sub.academic_year_grade_subject_id}`);
    setError(null);
    setSuccess(null);
    try {
      if (!staffId) {
        if (!sub.primary_assignment?.faculty_assignment_id) return;
        if (
          !window.confirm(
            `Remove ${sub.primary_assignment.teacher?.full_name || 'teacher'} from ${sub.subject_name} (${sec.grade_name} - ${sec.section_name})?`,
          )
        ) {
          return;
        }
        await AcademicManagementService.removeSubjectTeacher(
          sub.primary_assignment.faculty_assignment_id,
        );
        setSuccess(
          `Removed subject teacher for ${sub.subject_name} (${sec.grade_name} - ${sec.section_name}).`,
        );
      } else {
        await AcademicManagementService.assignSubjectTeacher({
          section_id: sec.section_id,
          academic_year_grade_subject_id: sub.academic_year_grade_subject_id,
          staff_id: staffId,
          assignment_role: 'primary',
          replace_existing: true,
        });
        setSuccess(
          `Assigned ${findTeacherName(staffId)} to ${sub.subject_name} (${sec.grade_name} - ${sec.section_name}).`,
        );
      }
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to update subject teacher assignment'));
    } finally {
      setSavingKey(null);
    }
  };

  const handleBulkCommit = async () => {
    const items = Object.values(pendingChanges);
    if (items.length === 0 || !selectedYearId) return;
    setSavingKey('bulk');
    setError(null);
    setSuccess(null);
    try {
      const res = await AcademicManagementService.bulkSaveFacultyAssignments({
        academic_year_id: selectedYearId,
        confirm_overwrite: true,
        class_teacher_assignments: items
          .filter((i) => i.kind === 'class_teacher')
          .map((i) => ({ section_id: i.section_id, staff_id: i.staff_id })),
        subject_teacher_assignments: items
          .filter((i) => i.kind === 'subject_teacher')
          .map((i) => ({
            section_id: i.section_id,
            academic_year_grade_subject_id: i.academic_year_grade_subject_id!,
            staff_id: i.staff_id,
            assignment_role: 'primary',
          })),
      });
      setPendingChanges({});
      setConfirmBulkOpen(false);
      setBulkMode(false);
      setSuccess(
        `Bulk save completed: ${res.classTeachersUpdated} class teacher(s) and ${res.subjectTeachersUpdated} subject teacher(s) updated.`,
      );
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Bulk assignment save failed'));
    } finally {
      setSavingKey(null);
    }
  };

  const handleCleanupDuplicates = async () => {
    if (!selectedYearId) return;
    if (
      !window.confirm(
        'Deactivate redundant duplicate active primary subject teacher assignments for this academic year?',
      )
    ) {
      return;
    }
    setSavingKey('cleanup');
    setError(null);
    setSuccess(null);
    try {
      const res =
        await AcademicManagementService.cleanupDuplicateFacultyAssignments(selectedYearId);
      setSuccess(`Cleaned up ${res.deactivated_count} duplicate subject assignment(s).`);
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to clean up duplicate assignments'));
    } finally {
      setSavingKey(null);
    }
  };

  const handleMapSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mappingGradeId || !mappingSubjectId) return;
    setSavingKey('map_subject');
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.mapGradeSubject(mappingGradeId, {
        subject_id: mappingSubjectId,
        subject_requirement: 'mandatory',
      });
      setMappingSubjectId('');
      setSuccess('Subject mapped to grade successfully.');
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to map subject to grade'));
    } finally {
      setSavingKey(null);
    }
  };

  const overview = matrix?.overview;
  const dq = matrix?.data_quality;
  const pendingList = Object.values(pendingChanges);

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.staff_id === selectedTeacherId) || null,
    [teachers, selectedTeacherId],
  );

  const teacherAssignments = useMemo(() => {
    if (!selectedTeacherId || !matrix?.sections) {
      return { classTeacherSections: [] as any[], subjectAssignments: [] as any[] };
    }
    const classTeacherSections: any[] = [];
    const subjectAssignments: any[] = [];
    for (const sec of matrix.sections) {
      if (sec.class_teacher?.staff_id === selectedTeacherId) {
        classTeacherSections.push(sec);
      }
      for (const sub of sec.subjects || []) {
        for (const a of sub.assignments || []) {
          if (a.staff_id === selectedTeacherId) {
            subjectAssignments.push({
              faculty_assignment_id: a.faculty_assignment_id,
              assignment_role: a.assignment_role,
              is_qualification_override: a.is_qualification_override,
              grade_id: sec.grade_id,
              grade_name: sec.grade_name,
              section_id: sec.section_id,
              section_name: sec.section_name,
              subject_id: sub.subject_id,
              subject_name: sub.subject_name,
              subject_code: sub.subject_code,
              academic_year_grade_subject_id: sub.academic_year_grade_subject_id,
            });
          }
        }
      }
    }
    return { classTeacherSections, subjectAssignments };
  }, [selectedTeacherId, matrix]);

  const addAssignSections = useMemo(() => {
    if (!addAssignGradeId || !matrix?.sections) return [];
    return matrix.sections.filter((s: any) => s.grade_id === addAssignGradeId);
  }, [addAssignGradeId, matrix]);

  const addAssignSubjects = useMemo(() => {
    if (!addAssignSectionId || !matrix?.sections) return [];
    const sec = matrix.sections.find((s: any) => s.section_id === addAssignSectionId);
    return sec?.subjects || [];
  }, [addAssignSectionId, matrix]);

  const handleTeacherAddAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacherId || !addAssignSectionId || !addAssignAygsId) {
      setError('Select a teacher, class, section, and subject.');
      return;
    }
    setSavingKey('teacher_add');
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.assignSubjectTeacher({
        section_id: addAssignSectionId,
        academic_year_grade_subject_id: addAssignAygsId,
        staff_id: selectedTeacherId,
        assignment_role: addAssignRole,
        replace_existing: addAssignRole === 'primary',
      });
      setAddAssignAygsId('');
      setSuccess(`Assigned ${selectedTeacher?.full_name || 'teacher'} successfully.`);
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to add teacher assignment'));
    } finally {
      setSavingKey(null);
    }
  };

  const handleRemoveTeacherAssignment = async (assignmentId: string, label: string) => {
    setSavingKey(`del_${assignmentId}`);
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.removeSubjectTeacher(assignmentId);
      setSuccess(`Removed assignment: ${label}.`);
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to remove assignment'));
    } finally {
      setSavingKey(null);
    }
  };

  // Build map of configured subjects per academic_year_grade_id from grade_offerings (includes grades with 0 sections)
  const configuredSubjectsByYearGrade = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        academic_year_grade_subject_id: string;
        subject_id: string;
        subject_name: string;
        subject_code: string;
        subject_requirement: string;
      }>
    >();
    if (Array.isArray(matrix?.grade_offerings)) {
      for (const go of matrix.grade_offerings) {
        map.set(
          go.academic_year_grade_id,
          (go.subjects || []).map((s: any) => ({
            academic_year_grade_subject_id: s.academic_year_grade_subject_id,
            subject_id: s.subject_id,
            subject_name: s.subject_name,
            subject_code: s.subject_code,
            subject_requirement: s.subject_requirement,
          })),
        );
      }
      return map;
    }
    for (const sec of matrix?.sections || []) {
      if (!sec.academic_year_grade_id || map.has(sec.academic_year_grade_id)) continue;
      map.set(
        sec.academic_year_grade_id,
        (sec.subjects || []).map((s: any) => ({
          academic_year_grade_subject_id: s.academic_year_grade_subject_id,
          subject_id: s.subject_id,
          subject_name: s.subject_name,
          subject_code: s.subject_code,
          subject_requirement: s.subject_requirement,
        })),
      );
    }
    return map;
  }, [matrix]);

  const subjectApplyPreview = useMemo(() => {
    const sourceSubjectIds =
      subjectConfigMode === 'copy'
        ? (configuredSubjectsByYearGrade.get(sourceCopyGradeId) || []).map((s) => s.subject_id)
        : selectedSubjectIds;

    const subjectNameMap = new Map(catalogSubjects.map((s) => [s.subject_id, s.subject_name]));

    return selectedTargetGradeIds.map((targetId) => {
      const yg = yearGrades.find((y) => y.academic_year_grade_id === targetId);
      const existing = configuredSubjectsByYearGrade.get(targetId) || [];
      const existingSet = new Set(existing.map((e) => e.subject_id));
      const newOnes = sourceSubjectIds.filter((id) => !existingSet.has(id));
      const alreadyOnes = sourceSubjectIds.filter((id) => existingSet.has(id));
      const toRemoveOnes =
        applyReplaceMode === 'replace'
          ? existing
              .filter((e) => !sourceSubjectIds.includes(e.subject_id))
              .map((e) => e.subject_name)
          : [];
      return {
        academic_year_grade_id: targetId,
        grade_name: yg?.grade_name || yg?.grade_code || 'Grade',
        newNames: newOnes.map((id) => subjectNameMap.get(id) || id),
        alreadyNames: alreadyOnes.map((id) => subjectNameMap.get(id) || id),
        toRemoveNames: toRemoveOnes,
      };
    });
  }, [
    subjectConfigMode,
    sourceCopyGradeId,
    selectedSubjectIds,
    selectedTargetGradeIds,
    applyReplaceMode,
    configuredSubjectsByYearGrade,
    catalogSubjects,
    yearGrades,
  ]);

  const handleBulkApplyOrCopySubjects = async () => {
    if (selectedTargetGradeIds.length === 0) {
      setError('Select at least one target grade.');
      return;
    }
    if (applyReplaceMode === 'replace' && !confirmReplace) {
      setError('Please check the confirmation box before replacing existing subjects.');
      return;
    }
    setSavingKey('bulk_subjects');
    setError(null);
    setSuccess(null);
    try {
      const res =
        subjectConfigMode === 'copy'
          ? await AcademicManagementService.copyGradeSubjects(sourceCopyGradeId, {
              target_academic_year_grade_ids: selectedTargetGradeIds,
              mode: applyReplaceMode,
              confirm_replace: confirmReplace,
            })
          : await AcademicManagementService.bulkMapGradeSubjects({
              target_academic_year_grade_ids: selectedTargetGradeIds,
              subject_ids: selectedSubjectIds,
              mode: applyReplaceMode,
              confirm_replace: confirmReplace,
            });
      setSuccess(
        `Applied subjects to ${res.target_count} grade(s): ${res.added_count} added, ${res.reactivated_count} reactivated, ${res.skipped_existing_count} unchanged${res.removed_count ? `, ${res.removed_count} removed` : ''}.`,
      );
      setConfirmReplace(false);
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to apply subjects'));
    } finally {
      setSavingKey(null);
    }
  };

  const handleRemoveGradeSubject = async (
    academicYearGradeId: string,
    aygsId: string,
    subjectName: string,
  ) => {
    setSavingKey(`rem_sub_${aygsId}`);
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.removeGradeSubject(academicYearGradeId, aygsId);
      setSuccess(`Removed subject "${subjectName}" from grade offering.`);
      await loadMatrix();
    } catch (err) {
      setError(extractAcademicApiError(err, 'Failed to remove subject'));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div data-testid="academic-teacher-allocation-page" className="p-6 max-w-7xl mx-auto space-y-6">
      <AcademicPageHeader
        title="Teacher Allocation"
        subtitle="Centralized Class Teacher and Subject Teacher assignment for every Grade, Section, and Subject."
        icon={UserCheck}
        onRefresh={handleManualRefresh}
        loading={loading}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select Academic Year"
              value={selectedYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                setPendingChanges({});
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-semibold"
            >
              {years.map((y) => (
                <option key={y.academic_year_id} value={y.academic_year_id}>
                  {y.academic_year_name} ({y.status})
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant={bulkMode ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setBulkMode((v) => !v);
                setConfirmBulkOpen(false);
              }}
            >
              <Save className="w-4 h-4 mr-1.5" />
              {bulkMode ? 'Bulk Mode Active' : 'Bulk Edit Mode'}
            </Button>
          </div>
        }
      />

      <div className="sticky top-2 z-20">
        <AcademicStatusBanner error={error} success={success} />
      </div>

      {/* View Mode Switcher */}
      <div
        role="tablist"
        aria-label="Allocation workspace view"
        className="flex flex-wrap border-b border-border gap-4"
      >
        {[
          { id: 'section', label: 'Section-Centric Allocation' },
          { id: 'teacher', label: 'Teacher-Centric Allocation' },
          { id: 'subjects', label: 'Subject Configuration' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={viewMode === tab.id}
            onClick={() => setViewMode(tab.id as any)}
            className={`pb-3 text-xs font-bold border-b-2 transition ${
              viewMode === tab.id
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Overview KPIs */}
      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <Card>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                Grades
              </div>
              <div className="text-2xl font-bold mt-1">{overview.total_grades}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                Sections
              </div>
              <div className="text-2xl font-bold mt-1">{overview.total_sections}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                Class Teachers
              </div>
              <div className="text-2xl font-bold text-emerald-600 mt-1">
                {overview.sections_with_class_teacher}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {overview.sections_without_class_teacher} pending
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                Subjects To Allocate
              </div>
              <div className="text-2xl font-bold mt-1">
                {overview.total_subjects_requiring_allocation}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                Subjects Assigned
              </div>
              <div className="text-2xl font-bold text-indigo-600 mt-1">
                {overview.completed_subject_assignments}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                Subjects Pending
              </div>
              <div className="text-2xl font-bold text-amber-600 mt-1">
                {overview.pending_subject_assignments}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase">
                Conflicts / Inactive
              </div>
              <div className="text-2xl font-bold text-red-600 mt-1">
                {overview.conflicting_assignments}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Quick Subject Mapping & Assignment Conflict Checks */}
      {yearGrades.length > 0 && (
        <Card className="border-border/70 bg-muted/20">
          <CardContent className="p-4 space-y-3">
            <form onSubmit={handleMapSubject} className="flex flex-wrap items-end gap-2">
              <div>
                <Label className="text-[11px]">Grade</Label>
                <select
                  value={mappingGradeId}
                  onChange={(e) => setMappingGradeId(e.target.value)}
                  className="block h-8 rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="">Select Grade...</option>
                  {yearGrades.map((g: any) => (
                    <option key={g.academic_year_grade_id} value={g.academic_year_grade_id}>
                      {g.grade_name || g.grade_code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-[11px]">Subject</Label>
                <select
                  value={mappingSubjectId}
                  onChange={(e) => setMappingSubjectId(e.target.value)}
                  className="block h-8 rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="">Select Subject...</option>
                  {catalogSubjects.map((s) => (
                    <option key={s.subject_id} value={s.subject_id}>
                      {s.subject_name} ({s.subject_code})
                    </option>
                  ))}
                </select>
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={!mappingGradeId || !mappingSubjectId || savingKey === 'map_subject'}
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Map Subject
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {dq &&
        (dq.inactive_teacher_assignments?.length > 0 ||
          dq.duplicate_primary_assignments?.length > 0) && (
          <Card className="border-amber-200 bg-amber-50/40">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-bold flex items-center gap-2 text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Academic Setup Data-Quality Checks
                </CardTitle>
                {dq.duplicate_primary_assignments?.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCleanupDuplicates}
                    disabled={savingKey === 'cleanup'}
                  >
                    Clean Up {dq.duplicate_primary_assignments.length} Duplicate(s)
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-amber-900">
              {dq.inactive_teacher_assignments?.length > 0 && (
                <div>
                  <span className="font-semibold">Inactive teacher assignments:</span>{' '}
                  {dq.inactive_teacher_assignments
                    .map((i: any) => `${i.label} (${i.staff_name})`)
                    .join('; ')}
                </div>
              )}
            </CardContent>
          </Card>
        )}

      {/* Bulk Review Bar */}
      {bulkMode && (
        <Card className="border-indigo-200 bg-indigo-50/50">
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-indigo-950">
                Bulk Assignment Queue: {pendingList.length} pending change(s)
              </div>
              <div className="text-xs text-indigo-800">
                Changes are queued locally until you confirm and save atomically.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setPendingChanges({});
                  setConfirmBulkOpen(false);
                }}
                disabled={pendingList.length === 0}
              >
                Clear Queue
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setConfirmBulkOpen(true)}
                disabled={pendingList.length === 0 || savingKey === 'bulk'}
              >
                Review & Save ({pendingList.length})
              </Button>
            </div>
          </CardContent>
          {confirmBulkOpen && pendingList.length > 0 && (
            <CardContent className="pt-0 pb-4 border-t border-indigo-200/60 space-y-3">
              <div className="text-xs font-semibold text-indigo-950 pt-3">
                Confirm Atomic Bulk Changes:
              </div>
              <ul className="text-xs space-y-1 max-h-40 overflow-y-auto">
                {pendingList.map((p) => (
                  <li key={p.key} className="flex items-center justify-between gap-2">
                    <span>{p.label}</span>
                    <Badge variant="outline">{p.teacher_name}</Badge>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmBulkOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleBulkCommit}
                  disabled={savingKey === 'bulk'}
                >
                  {savingKey === 'bulk' ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                  )}
                  Confirm & Save All
                </Button>
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {viewMode === 'section' && (
        <>
          {/* Filters */}
          <Card>
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <Label className="text-xs">Grade</Label>
                <select
                  aria-label="Filter by Grade"
                  value={selectedGradeId}
                  onChange={(e) => {
                    setSelectedGradeId(e.target.value);
                    setSelectedSectionId('');
                  }}
                  className="mt-1 w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="">All Grades</option>
                  {uniqueGrades.map((g) => (
                    <option key={g.grade_id} value={g.grade_id}>
                      {g.grade_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Section</Label>
                <select
                  aria-label="Filter by Section"
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="mt-1 w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="">All Sections</option>
                  {(matrix?.sections || []).map((s: any) => (
                    <option key={s.section_id} value={s.section_id}>
                      {s.grade_name} - {s.section_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Subject</Label>
                <select
                  aria-label="Filter by Subject"
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="mt-1 w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="">All Subjects</option>
                  {uniqueSubjects.map((s) => (
                    <option key={s.subject_id} value={s.subject_id}>
                      {s.subject_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Assigned Teacher</Label>
                <select
                  aria-label="Filter by Teacher"
                  value={selectedTeacherFilter}
                  onChange={(e) => setSelectedTeacherFilter(e.target.value)}
                  className="mt-1 w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="">All Teachers</option>
                  {teachers.map((t) => (
                    <option key={t.staff_id} value={t.staff_id}>
                      {t.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Status</Label>
                <select
                  aria-label="Filter by Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="mt-1 w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="all">All Statuses</option>
                  <option value="assigned">Assigned</option>
                  <option value="pending">Pending</option>
                  <option value="conflict">Conflicts / Inactive</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Search Teacher / Subject</Label>
                <div className="relative mt-1">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                  <Input
                    value={teacherSearch}
                    onChange={(e) => {
                      setTeacherSearch(e.target.value);
                      setSearchQuery(e.target.value);
                    }}
                    placeholder="Filter list..."
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Sections & Subject Assignment Tables */}
          {loading ? (
            <Card>
              <CardContent className="p-10 flex items-center justify-center text-sm text-muted-foreground gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading academic assignments...
              </CardContent>
            </Card>
          ) : !matrix?.sections || matrix.sections.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center space-y-2">
                <Layers className="w-8 h-8 text-muted-foreground mx-auto" />
                <div className="text-sm font-semibold">
                  No sections found for the selected filters
                </div>
                <div className="text-xs text-muted-foreground">
                  Ensure grades and sections are created for this academic year in Grades &
                  Sections.
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {matrix.sections.map((sec: any) => {
                const pendingCt = pendingChanges[`ct:${sec.section_id}`];
                const currentCtId = pendingCt
                  ? pendingCt.staff_id || ''
                  : sec.class_teacher_id || '';
                const ctAssigned = Boolean(currentCtId);

                return (
                  <Card key={sec.section_id}>
                    <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                        <div>
                          <CardTitle className="text-base font-bold flex items-center gap-2">
                            <span>
                              {sec.grade_name} — Section {sec.section_name}
                            </span>
                            <Badge
                              variant="outline"
                              className={getAcademicStatusBadgeClass(
                                ctAssigned ? 'active' : 'planning',
                              )}
                            >
                              {ctAssigned ? 'Class Teacher Assigned' : 'Class Teacher Pending'}
                            </Badge>
                          </CardTitle>
                          <CardDescription className="text-xs mt-0.5">
                            Room: {sec.room_no || '—'} · Capacity: {sec.capacity ?? '—'} · Subjects:{' '}
                            {sec.subjects?.length || 0}
                          </CardDescription>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                            <UserCheck className="w-4 h-4 text-indigo-600" />
                            <span>Class Teacher:</span>
                          </div>
                          <select
                            aria-label={`Class Teacher for ${sec.grade_name} Section ${sec.section_name}`}
                            value={currentCtId}
                            disabled={savingKey === `ct:${sec.section_id}`}
                            onChange={(e) => handleClassTeacherChange(sec, e.target.value)}
                            className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs min-w-[210px]"
                          >
                            <option value="">Unassigned</option>
                            {filteredTeachers.map((t) => (
                              <option key={t.staff_id} value={t.staff_id}>
                                {t.full_name}
                                {t.designation_name ? ` (${t.designation_name})` : ''}
                              </option>
                            ))}
                          </select>
                          {pendingCt && (
                            <Badge variant="outline" className="text-indigo-700 border-indigo-300">
                              Queued
                            </Badge>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="p-0">
                      {!sec.subjects || sec.subjects.length === 0 ? (
                        <div className="p-4 text-xs text-muted-foreground flex items-center gap-2">
                          <BookOpen className="w-4 h-4" />
                          No subjects mapped to {sec.grade_name} for this academic year.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-border bg-muted/30 text-left text-muted-foreground">
                                <th className="py-2.5 px-4 font-semibold">Subject</th>
                                <th className="py-2.5 px-4 font-semibold">Requirement</th>
                                <th className="py-2.5 px-4 font-semibold">Assigned Teacher</th>
                                <th className="py-2.5 px-4 font-semibold">Status</th>
                                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                              {sec.subjects.map((sub: any) => {
                                const stKey = `st:${sec.section_id}:${sub.academic_year_grade_subject_id}`;
                                const pendingSt = pendingChanges[stKey];
                                const currentStaffId = pendingSt
                                  ? pendingSt.staff_id || ''
                                  : sub.primary_assignment?.staff_id || '';
                                const isBusy = savingKey === stKey;

                                return (
                                  <tr
                                    key={sub.academic_year_grade_subject_id}
                                    className="hover:bg-muted/20"
                                  >
                                    <td className="py-2.5 px-4">
                                      <div className="font-semibold text-foreground">
                                        {sub.subject_name}
                                      </div>
                                      <div className="text-[11px] text-muted-foreground">
                                        {sub.subject_code}
                                        {sub.weekly_periods
                                          ? ` · ${sub.weekly_periods} periods/wk`
                                          : ''}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-4 capitalize text-muted-foreground">
                                      {sub.subject_requirement}
                                    </td>
                                    <td className="py-2.5 px-4">
                                      <select
                                        aria-label={`Assign teacher for ${sub.subject_name} in ${sec.grade_name} Section ${sec.section_name}`}
                                        value={currentStaffId}
                                        disabled={isBusy}
                                        onChange={(e) =>
                                          handleSubjectTeacherChange(sec, sub, e.target.value)
                                        }
                                        className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs min-w-[220px]"
                                      >
                                        <option value="">Not Assigned</option>
                                        {filteredTeachers.map((t) => {
                                          const qualified = t.qualified_subject_ids.includes(
                                            sub.subject_id,
                                          );
                                          return (
                                            <option key={t.staff_id} value={t.staff_id}>
                                              {t.full_name}
                                              {qualified ? ' ★ Qualified' : ''}
                                              {t.designation_name ? ` — ${t.designation_name}` : ''}
                                            </option>
                                          );
                                        })}
                                      </select>
                                    </td>
                                    <td className="py-2.5 px-4">
                                      {pendingSt ? (
                                        <Badge
                                          variant="outline"
                                          className="text-indigo-700 border-indigo-300"
                                        >
                                          Queued
                                        </Badge>
                                      ) : (
                                        <Badge
                                          variant="outline"
                                          className={getAcademicStatusBadgeClass(
                                            sub.status === 'assigned'
                                              ? 'active'
                                              : sub.status === 'conflict'
                                                ? 'archived'
                                                : 'planning',
                                          )}
                                        >
                                          {sub.status === 'assigned'
                                            ? 'Assigned'
                                            : sub.status === 'conflict'
                                              ? 'Conflict'
                                              : 'Pending'}
                                        </Badge>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-4 text-right">
                                      {sub.primary_assignment?.faculty_assignment_id &&
                                      !bulkMode ? (
                                        <Button
                                          type="button"
                                          size="icon-sm"
                                          variant="ghost"
                                          title="Remove assignment"
                                          disabled={isBusy}
                                          onClick={() => handleSubjectTeacherChange(sec, sub, '')}
                                        >
                                          <Trash2 className="w-4 h-4 text-red-500" />
                                        </Button>
                                      ) : (
                                        <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                                          <Users className="w-3.5 h-3.5" />
                                          {currentStaffId ? 'Ready' : 'Select'}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {viewMode === 'teacher' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold">Select Teacher</CardTitle>
              <CardDescription>
                Search active staff and manage all cross-class, section, and subject assignments.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  aria-label="Search teacher directory"
                  placeholder="Search by name, code, designation..."
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  className="pl-8 h-9 text-xs"
                />
              </div>
              <div className="max-h-[420px] overflow-y-auto space-y-1.5 pr-1">
                {filteredTeachers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    No matching active teachers found.
                  </div>
                ) : (
                  filteredTeachers.map((t) => {
                    const isSelected = t.staff_id === selectedTeacherId;
                    return (
                      <button
                        key={t.staff_id}
                        type="button"
                        onClick={() => setSelectedTeacherId(t.staff_id)}
                        className={`w-full text-left p-2.5 rounded-lg border transition ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/70'
                            : 'border-border/60 hover:bg-muted/40'
                        }`}
                      >
                        <div className="font-semibold text-sm">{t.full_name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {t.employee_code}
                          {t.department_name ? ` · ${t.department_name}` : ''}
                          {t.designation_name ? ` · ${t.designation_name}` : ''}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            {!selectedTeacher ? (
              <CardContent className="py-16 text-center text-sm text-muted-foreground">
                Select a teacher on the left to view existing assignments and add cross-class
                allocations.
              </CardContent>
            ) : (
              <>
                <CardHeader className="border-b border-border/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base font-bold">
                        {selectedTeacher.full_name}
                      </CardTitle>
                      <CardDescription>
                        {selectedTeacher.employee_code}
                        {selectedTeacher.department_name
                          ? ` · ${selectedTeacher.department_name}`
                          : ''}
                        {selectedTeacher.designation_name
                          ? ` · ${selectedTeacher.designation_name}`
                          : ''}
                        {selectedTeacher.email ? ` · ${selectedTeacher.email}` : ''}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={getAcademicStatusBadgeClass('active')}>
                        Active
                      </Badge>
                      <Badge variant="outline">
                        {teacherAssignments.subjectAssignments.length} Subject Assignment(s)
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-5">
                  {teacherAssignments.classTeacherSections.length > 0 && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs">
                      <span className="font-bold text-emerald-900">
                        Class Teacher Responsibility:{' '}
                      </span>
                      {teacherAssignments.classTeacherSections
                        .map((s) => `${s.grade_name} — Section ${s.section_name}`)
                        .join(', ')}
                    </div>
                  )}

                  {/* Add Assignment Form */}
                  <form
                    onSubmit={handleTeacherAddAssignment}
                    className="rounded-xl border border-border/70 bg-muted/20 p-3.5 space-y-3"
                  >
                    <div className="text-xs font-bold uppercase text-muted-foreground">
                      Add Subject Assignment
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <div>
                        <Label className="text-[11px]">Class / Grade</Label>
                        <select
                          aria-label="Select Grade for Assignment"
                          value={addAssignGradeId}
                          onChange={(e) => {
                            setAddAssignGradeId(e.target.value);
                            setAddAssignSectionId('');
                            setAddAssignAygsId('');
                          }}
                          className="mt-1 w-full h-8 rounded-lg border border-input bg-background px-2 text-xs"
                        >
                          <option value="">Select Class...</option>
                          {uniqueGrades.map((g) => (
                            <option key={g.grade_id} value={g.grade_id}>
                              {g.grade_name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <Label className="text-[11px]">Section</Label>
                        <select
                          aria-label="Select Section for Assignment"
                          value={addAssignSectionId}
                          disabled={!addAssignGradeId}
                          onChange={(e) => {
                            setAddAssignSectionId(e.target.value);
                            setAddAssignAygsId('');
                          }}
                          className="mt-1 w-full h-8 rounded-lg border border-input bg-background px-2 text-xs"
                        >
                          <option value="">Select Section...</option>
                          {addAssignSections.map((s: any) => (
                            <option key={s.section_id} value={s.section_id}>
                              Section {s.section_name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <Label className="text-[11px]">Subject</Label>
                        <select
                          aria-label="Select Subject for Assignment"
                          value={addAssignAygsId}
                          disabled={!addAssignSectionId}
                          onChange={(e) => setAddAssignAygsId(e.target.value)}
                          className="mt-1 w-full h-8 rounded-lg border border-input bg-background px-2 text-xs"
                        >
                          <option value="">Select Subject...</option>
                          {addAssignSubjects.map((sub: any) => (
                            <option
                              key={sub.academic_year_grade_subject_id}
                              value={sub.academic_year_grade_subject_id}
                            >
                              {sub.subject_name} ({sub.subject_code})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <Label className="text-[11px]">Role</Label>
                        <select
                          aria-label="Select Assignment Role"
                          value={addAssignRole}
                          onChange={(e) => setAddAssignRole(e.target.value as any)}
                          className="mt-1 w-full h-8 rounded-lg border border-input bg-background px-2 text-xs"
                        >
                          <option value="primary">Primary Teacher</option>
                          <option value="co_teacher">Co-Teacher</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={
                          savingKey === 'teacher_add' || !addAssignSectionId || !addAssignAygsId
                        }
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Add Assignment
                      </Button>
                    </div>
                  </form>

                  {/* Existing Teacher Assignments Table */}
                  <div className="overflow-x-auto rounded-lg border border-border/60">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/40 text-xs text-muted-foreground">
                        <tr>
                          <th className="py-2.5 px-3 text-left font-medium">Class</th>
                          <th className="py-2.5 px-3 text-left font-medium">Section</th>
                          <th className="py-2.5 px-3 text-left font-medium">Subject</th>
                          <th className="py-2.5 px-3 text-left font-medium">Role</th>
                          <th className="py-2.5 px-3 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {teacherAssignments.subjectAssignments.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-8 text-center text-xs text-muted-foreground"
                            >
                              No subject assignments yet for this teacher in the selected academic
                              year.
                            </td>
                          </tr>
                        ) : (
                          teacherAssignments.subjectAssignments.map((a) => (
                            <tr key={a.faculty_assignment_id}>
                              <td className="py-2.5 px-3 font-medium">{a.grade_name}</td>
                              <td className="py-2.5 px-3">Section {a.section_name}</td>
                              <td className="py-2.5 px-3">
                                <span className="font-semibold">{a.subject_name}</span>{' '}
                                <span className="text-xs text-muted-foreground">
                                  ({a.subject_code})
                                </span>
                              </td>
                              <td className="py-2.5 px-3 capitalize text-xs">
                                {a.assignment_role}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  disabled={savingKey === `del_${a.faculty_assignment_id}`}
                                  onClick={() =>
                                    handleRemoveTeacherAssignment(
                                      a.faculty_assignment_id,
                                      `${a.grade_name} ${a.section_name} - ${a.subject_name}`,
                                    )
                                  }
                                  title="Remove assignment"
                                >
                                  <Trash2 className="w-4 h-4 text-red-500" />
                                </Button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </>
            )}
          </Card>
        </div>
      )}

      {viewMode === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-600" />
                Bulk Apply / Copy Subjects
              </CardTitle>
              <CardDescription>
                Apply subjects to multiple grades or copy from an existing grade with preview.
              </CardDescription>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 mt-2">
                <button
                  type="button"
                  onClick={() => setSubjectConfigMode('apply')}
                  className={`rounded-md px-2 py-1.5 text-xs font-semibold ${
                    subjectConfigMode === 'apply'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground'
                  }`}
                >
                  Apply Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSubjectConfigMode('copy')}
                  className={`rounded-md px-2 py-1.5 text-xs font-semibold ${
                    subjectConfigMode === 'copy'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground'
                  }`}
                >
                  Copy From Grade
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {subjectConfigMode === 'copy' ? (
                <div className="space-y-1.5">
                  <Label className="text-xs">Source Grade Offering</Label>
                  <select
                    value={sourceCopyGradeId}
                    onChange={(e) => setSourceCopyGradeId(e.target.value)}
                    className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="">Select Source Grade...</option>
                    {yearGrades.map((yg) => (
                      <option key={yg.academic_year_grade_id} value={yg.academic_year_grade_id}>
                        {yg.grade_name || yg.grade_code} (
                        {
                          (configuredSubjectsByYearGrade.get(yg.academic_year_grade_id) || [])
                            .length
                        }{' '}
                        subjects)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs">Select Subjects ({selectedSubjectIds.length})</Label>
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-border/70 p-2 space-y-1">
                    {catalogSubjects.map((sub) => {
                      const checked = selectedSubjectIds.includes(sub.subject_id);
                      return (
                        <label
                          key={sub.subject_id}
                          className="flex items-center gap-2 text-xs cursor-pointer py-0.5"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedSubjectIds((prev) =>
                                e.target.checked
                                  ? [...prev, sub.subject_id]
                                  : prev.filter((id) => id !== sub.subject_id),
                              )
                            }
                          />
                          <span>
                            {sub.subject_name}{' '}
                            <span className="text-muted-foreground">({sub.subject_code})</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">Target Grades ({selectedTargetGradeIds.length})</Label>
                <div className="max-h-36 overflow-y-auto rounded-lg border border-border/70 p-2 space-y-1">
                  {yearGrades.map((yg) => {
                    const checked = selectedTargetGradeIds.includes(yg.academic_year_grade_id);
                    return (
                      <label
                        key={yg.academic_year_grade_id}
                        className="flex items-center gap-2 text-xs cursor-pointer py-0.5"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedTargetGradeIds((prev) =>
                              e.target.checked
                                ? [...prev, yg.academic_year_grade_id]
                                : prev.filter((id) => id !== yg.academic_year_grade_id),
                            )
                          }
                        />
                        <span>{yg.grade_name || yg.grade_code}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Application Behavior</Label>
                <select
                  value={applyReplaceMode}
                  onChange={(e) => {
                    setApplyReplaceMode(e.target.value as any);
                    setConfirmReplace(false);
                  }}
                  className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="add_missing">Add Missing Subjects Only (Safe Default)</option>
                  <option value="replace">Replace Existing Subjects</option>
                </select>
                {applyReplaceMode === 'replace' && (
                  <label className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmReplace}
                      onChange={(e) => setConfirmReplace(e.target.checked)}
                    />
                    <span>
                      I confirm replacing existing unlinked subjects on the selected target grades.
                    </span>
                  </label>
                )}
              </div>

              {subjectApplyPreview.length > 0 && (
                <div className="rounded-lg border border-border/70 bg-muted/30 p-2.5 space-y-1.5 text-xs">
                  <div className="font-semibold">Preview</div>
                  {subjectApplyPreview.map((p) => (
                    <div key={p.academic_year_grade_id} className="border-t border-border/50 pt-1">
                      <div className="font-semibold">{p.grade_name}</div>
                      <div className="text-emerald-700">
                        + New ({p.newNames.length}): {p.newNames.join(', ') || 'None'}
                      </div>
                      <div className="text-muted-foreground">
                        = Unchanged ({p.alreadyNames.length}): {p.alreadyNames.join(', ') || 'None'}
                      </div>
                      {p.toRemoveNames.length > 0 && (
                        <div className="text-red-600">
                          - Remove ({p.toRemoveNames.length}): {p.toRemoveNames.join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="button"
                className="w-full"
                disabled={
                  savingKey === 'bulk_subjects' ||
                  selectedTargetGradeIds.length === 0 ||
                  (subjectConfigMode === 'apply' && selectedSubjectIds.length === 0) ||
                  (subjectConfigMode === 'copy' && !sourceCopyGradeId) ||
                  (applyReplaceMode === 'replace' && !confirmReplace)
                }
                onClick={handleBulkApplyOrCopySubjects}
              >
                {subjectConfigMode === 'copy'
                  ? 'Copy Subjects to Selected Grades'
                  : 'Apply Subjects to Selected Grades'}
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base font-bold">Configured Subjects by Grade</CardTitle>
              <CardDescription>
                View active subject offerings per grade and remove unlinked subjects safely.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {yearGrades.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  No grade offerings found for the selected academic year.
                </div>
              ) : (
                yearGrades.map((yg) => {
                  const subs = configuredSubjectsByYearGrade.get(yg.academic_year_grade_id) || [];
                  return (
                    <div
                      key={yg.academic_year_grade_id}
                      className="p-3.5 rounded-xl border border-border/70 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">{yg.grade_name || yg.grade_code}</span>
                        <Badge variant="outline">{subs.length} subject(s)</Badge>
                      </div>
                      {subs.length === 0 ? (
                        <div className="text-xs text-muted-foreground">
                          No subjects configured yet for this grade.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {subs.map((sub) => (
                            <span
                              key={sub.academic_year_grade_subject_id}
                              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/30 px-2.5 py-1 text-xs font-medium"
                            >
                              {sub.subject_name}
                              <button
                                type="button"
                                disabled={
                                  savingKey === `rem_sub_${sub.academic_year_grade_subject_id}`
                                }
                                onClick={() =>
                                  handleRemoveGradeSubject(
                                    yg.academic_year_grade_id,
                                    sub.academic_year_grade_subject_id,
                                    sub.subject_name,
                                  )
                                }
                                title={`Remove ${sub.subject_name}`}
                                className="text-muted-foreground hover:text-red-600"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};
