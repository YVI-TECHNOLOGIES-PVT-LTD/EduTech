import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Layers,
  Plus,
  Trash2,
  GraduationCap,
  Pencil,
  Check,
  X,
  Power,
  CopyPlus,
  Search,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AcademicManagementService,
  AcademicYearItem,
  GradeItem,
  AcademicYearGradeItem,
  SectionItem,
  extractAcademicApiError,
} from '../services/academic.service';
import {
  AcademicPageHeader,
  AcademicStatusBanner,
  getAcademicStatusBadgeClass,
} from '../components/AcademicPageHeader';
import { generateNextSectionNames } from '../utils/section-sequence.util';

export const GradesAndSectionsPage: React.FC = () => {
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>(() => {
    try {
      return sessionStorage.getItem('edulyfe:gradesSectionsYearId') || '';
    } catch {
      return '';
    }
  });
  const [grades, setGrades] = useState<GradeItem[]>([]);
  const [yearGrades, setYearGrades] = useState<AcademicYearGradeItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'sections' | 'offerings'>('sections');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [gradeForm, setGradeForm] = useState({
    grade_code: '',
    grade_name: '',
    board: 'CBSE',
    display_order: '1',
  });
  const [offeringForm, setOfferingForm] = useState({ grade_id: '', intake_capacity: '120' });
  const [sectionForm, setSectionForm] = useState({
    academic_year_grade_id: '',
    section_name: '',
    room_no: '',
    capacity: '40',
    class_teacher_id: '',
  });
  const [creationMode, setCreationMode] = useState<'single' | 'bulk'>('single');
  const [bulkForm, setBulkForm] = useState({
    academic_year_grade_id: '',
    count: '4',
    capacity: '40',
  });
  const [suggestedSingleName, setSuggestedSingleName] = useState<string>('');
  const [bulkPreviewNames, setBulkPreviewNames] = useState<string[]>([]);
  const [gradeFilter, setGradeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sectionSearch, setSectionSearch] = useState<string>('');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    section_name: '',
    room_no: '',
    capacity: '',
    is_active: true,
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadData = useCallback(async (preferredYearId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [yearsRes, gradesRes, staffRes] = await Promise.all([
        AcademicManagementService.listAcademicYears({ limit: 50 }),
        AcademicManagementService.listGrades({ limit: 100 }),
        AcademicManagementService.listStaffDirectory().catch(() => []),
      ]);

      setYears(Array.isArray(yearsRes?.items) ? yearsRes.items : []);
      setGrades(
        Array.isArray(gradesRes?.items)
          ? gradesRes.items
          : Array.isArray(gradesRes)
            ? (gradesRes as any)
            : [],
      );
      setStaffList(Array.isArray(staffRes) ? staffRes : []);

      const yearId =
        preferredYearId ||
        yearsRes.items.find((y) => y.status === 'teaching')?.academic_year_id ||
        yearsRes.items[0]?.academic_year_id ||
        '';
      setSelectedYearId(yearId);

      if (yearId) {
        const [ygList, secRes] = await Promise.all([
          AcademicManagementService.listYearGrades(yearId),
          AcademicManagementService.listSections({ academic_year_id: yearId, limit: 100 }),
        ]);
        setYearGrades(ygList);
        setSections(secRes.items);
      } else {
        const secRes = await AcademicManagementService.listSections({ limit: 100 });
        setYearGrades([]);
        setSections(secRes.items);
      }
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to load grades & sections'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleYearChange = async (yearId: string) => {
    setSelectedYearId(yearId);
    try {
      sessionStorage.setItem('edulyfe:gradesSectionsYearId', yearId);
    } catch {}
    await loadData(yearId);
  };

  const handleCreateGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeForm.grade_code.trim() || !gradeForm.grade_name.trim()) {
      setError('Grade code and grade name are required.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await AcademicManagementService.createGrade({
        grade_code: gradeForm.grade_code.trim(),
        grade_name: gradeForm.grade_name.trim(),
        board: gradeForm.board.trim() || null,
        display_order: Number(gradeForm.display_order) || 1,
      });
      setSuccess(`Created grade "${created.grade_name}".`);
      setGradeForm({ grade_code: '', grade_name: '', board: 'CBSE', display_order: '1' });
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to create grade'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateOffering = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedYearId || !offeringForm.grade_id) {
      setError('Select both an academic year and a master grade.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.createYearGrade(selectedYearId, {
        grade_id: offeringForm.grade_id,
        intake_capacity: offeringForm.intake_capacity ? Number(offeringForm.intake_capacity) : null,
      });
      setSuccess('Mapped grade offering to selected academic year.');
      setOfferingForm({ grade_id: '', intake_capacity: '120' });
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to map grade offering'));
    } finally {
      setSaving(false);
    }
  };

  const getExistingNamesForOffering = useCallback(
    (academicYearGradeId: string) =>
      sections
        .filter((s) => s.academic_year_grade_id === academicYearGradeId)
        .map((s) => s.section_name),
    [sections],
  );

  // Sync suggested next name for Single Section creation
  useEffect(() => {
    const ygId = sectionForm.academic_year_grade_id;
    if (!ygId) {
      setSuggestedSingleName('');
      return;
    }
    const localNext = generateNextSectionNames(getExistingNamesForOffering(ygId), 1)[0] || 'A';
    setSuggestedSingleName(localNext);
    setSectionForm((prev) =>
      prev.academic_year_grade_id === ygId && !prev.section_name
        ? { ...prev, section_name: localNext }
        : prev,
    );

    let cancelled = false;
    AcademicManagementService.getNextSectionNames(ygId, 1)
      .then((res) => {
        if (!cancelled && res.next_names?.[0]) {
          setSuggestedSingleName(res.next_names[0]);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sectionForm.academic_year_grade_id, getExistingNamesForOffering]);

  // Sync live preview names for Bulk Section creation
  useEffect(() => {
    const ygId = bulkForm.academic_year_grade_id;
    const count = Number(bulkForm.count);
    if (!ygId || !Number.isInteger(count) || count < 1 || count > 50) {
      setBulkPreviewNames([]);
      return;
    }
    const localPreview = generateNextSectionNames(getExistingNamesForOffering(ygId), count);
    setBulkPreviewNames(localPreview);

    let cancelled = false;
    AcademicManagementService.getNextSectionNames(ygId, count)
      .then((res) => {
        if (!cancelled && Array.isArray(res.next_names)) {
          setBulkPreviewNames(res.next_names);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [bulkForm.academic_year_grade_id, bulkForm.count, getExistingNamesForOffering]);

  const filteredSections = useMemo(() => {
    const q = sectionSearch.trim().toLowerCase();
    return sections.filter((sec) => {
      if (gradeFilter && sec.academic_year_grade_id !== gradeFilter) return false;
      if (statusFilter === 'active' && !sec.is_active) return false;
      if (statusFilter === 'inactive' && sec.is_active) return false;
      if (q) {
        const hay = [
          sec.grade_name,
          sec.grade_code,
          sec.section_name,
          sec.room_no,
          sec.class_teacher_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sections, gradeFilter, statusFilter, sectionSearch]);

  const sectionSummary = useMemo(() => {
    const activeCount = filteredSections.filter((s) => s.is_active).length;
    const totalStudents = filteredSections.reduce((sum, s) => sum + (s.student_count ?? 0), 0);
    return { total: filteredSections.length, active: activeCount, students: totalStudents };
  }, [filteredSections]);

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionForm.academic_year_grade_id || !sectionForm.section_name.trim()) {
      setError('Select a grade offering and enter a section name.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await AcademicManagementService.createSection({
        academic_year_grade_id: sectionForm.academic_year_grade_id,
        section_name: sectionForm.section_name.trim(),
        room_no: sectionForm.room_no.trim() || null,
        capacity: sectionForm.capacity ? Number(sectionForm.capacity) : null,
        class_teacher_id: sectionForm.class_teacher_id || null,
      });
      setSuccess(`Created Section "${created.section_name}".`);
      setSectionForm({
        academic_year_grade_id: sectionForm.academic_year_grade_id,
        section_name: '',
        room_no: '',
        capacity: sectionForm.capacity || '40',
        class_teacher_id: '',
      });
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to create section'));
    } finally {
      setSaving(false);
    }
  };

  const handleBulkCreateSections = async (e: React.FormEvent) => {
    e.preventDefault();
    const count = Number(bulkForm.count);
    if (!bulkForm.academic_year_grade_id) {
      setError('Select a grade offering for bulk section creation.');
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      setError('Number of sections must be a whole number between 1 and 50.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await AcademicManagementService.bulkCreateSections({
        academic_year_grade_id: bulkForm.academic_year_grade_id,
        count,
        section_names: bulkPreviewNames.length === count ? bulkPreviewNames : undefined,
        capacity: bulkForm.capacity ? Number(bulkForm.capacity) : null,
      });
      const createdNames = res.sections.map((s) => s.section_name).join(', ');
      setSuccess(`Created ${res.created_count} section(s): ${createdNames}.`);
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to bulk create sections'));
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (sec: SectionItem) => {
    setEditingSectionId(sec.section_id);
    setEditForm({
      section_name: sec.section_name,
      room_no: sec.room_no || '',
      capacity: sec.capacity !== null && sec.capacity !== undefined ? String(sec.capacity) : '',
      is_active: sec.is_active,
    });
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async (sectionId: string) => {
    if (!editForm.section_name.trim()) {
      setError('Section name cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await AcademicManagementService.updateSection(sectionId, {
        section_name: editForm.section_name.trim(),
        room_no: editForm.room_no.trim() || null,
        capacity: editForm.capacity ? Number(editForm.capacity) : null,
        is_active: editForm.is_active,
      });
      setSuccess(`Updated Section "${updated.section_name}".`);
      setEditingSectionId(null);
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to update section'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (sec: SectionItem) => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await AcademicManagementService.updateSection(sec.section_id, {
        is_active: !sec.is_active,
      });
      setSuccess(
        `Section "${updated.section_name}" marked ${updated.is_active ? 'Active' : 'Inactive'}.`,
      );
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to update section status'));
    } finally {
      setSaving(false);
    }
  };

  const handleAssignTeacher = async (sectionId: string, staffId: string) => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.assignClassTeacher(sectionId, staffId || null);
      setSuccess('Updated section class teacher assignment.');
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to update class teacher assignment'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async (sectionId: string, name: string) => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await AcademicManagementService.deleteSection(sectionId);
      setSuccess(`Deleted section "${name}".`);
      setConfirmDeleteId(null);
      await loadData(selectedYearId);
    } catch (err: any) {
      setError(extractAcademicApiError(err, 'Failed to delete section'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="academic-classes-page" className="p-6 max-w-7xl mx-auto space-y-6">
      <AcademicPageHeader
        title="Grades & Sections"
        subtitle="Manage master grade definitions, academic-year grade offerings, classroom sections, and class teacher assignments."
        icon={Layers}
        onRefresh={() => {
          AcademicManagementService.clearCache([
            'years',
            'grades',
            'yearGrades',
            'sections',
            'staff',
          ]);
          loadData(selectedYearId);
        }}
        loading={loading}
        actions={
          <select
            aria-label="Filter by academic year"
            value={selectedYearId}
            onChange={(e) => handleYearChange(e.target.value)}
            className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold"
          >
            <option value="">All Academic Years</option>
            {years.map((y) => (
              <option key={y.academic_year_id} value={y.academic_year_id}>
                {y.academic_year_name} ({y.status})
              </option>
            ))}
          </select>
        }
      />

      <div className="sticky top-2 z-20">
        <AcademicStatusBanner error={error} success={success} />
      </div>

      {/* Section Tabs */}
      <div className="flex border-b border-border gap-4">
        {[
          { id: 'sections', label: `Sections & Class Teachers (${sections.length})` },
          { id: 'offerings', label: `Year Grade Offerings (${yearGrades.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`pb-3 text-xs font-bold border-b-2 transition ${
              activeTab === tab.id
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'sections' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                {creationMode === 'single' ? (
                  <Plus className="w-4 h-4 text-indigo-600" />
                ) : (
                  <CopyPlus className="w-4 h-4 text-indigo-600" />
                )}
                Create Sections
              </CardTitle>
              <CardDescription>
                Create a single section or generate multiple alphabetical sections at once.
              </CardDescription>
              <div
                role="tablist"
                aria-label="Section creation mode"
                className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 mt-2"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={creationMode === 'single'}
                  onClick={() => setCreationMode('single')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    creationMode === 'single'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Single Section
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={creationMode === 'bulk'}
                  onClick={() => setCreationMode('bulk')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    creationMode === 'bulk'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Multiple Sections
                </button>
              </div>
            </CardHeader>
            <CardContent>
              {creationMode === 'single' ? (
                <form onSubmit={handleCreateSection} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="sec-offering">Grade Offering</Label>
                    <select
                      id="sec-offering"
                      value={sectionForm.academic_year_grade_id}
                      onChange={(e) => {
                        const ygId = e.target.value;
                        const nextName = ygId
                          ? generateNextSectionNames(getExistingNamesForOffering(ygId), 1)[0] || 'A'
                          : '';
                        setSectionForm((p) => ({
                          ...p,
                          academic_year_grade_id: ygId,
                          section_name: nextName,
                        }));
                      }}
                      className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-sm"
                    >
                      <option value="">-- Select Grade Offering --</option>
                      {yearGrades.map((yg) => (
                        <option key={yg.academic_year_grade_id} value={yg.academic_year_grade_id}>
                          {yg.grade_name || yg.grade_code} ({(yg.sections || []).length} existing)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="sec-name">Section Name</Label>
                        {suggestedSingleName &&
                          sectionForm.section_name.trim().toUpperCase() !== suggestedSingleName && (
                            <button
                              type="button"
                              onClick={() =>
                                setSectionForm((p) => ({ ...p, section_name: suggestedSingleName }))
                              }
                              className="text-[11px] font-semibold text-indigo-600 hover:underline"
                            >
                              Use {suggestedSingleName}
                            </button>
                          )}
                      </div>
                      <Input
                        id="sec-name"
                        placeholder={
                          suggestedSingleName ? `Suggested: ${suggestedSingleName}` : 'e.g. A'
                        }
                        maxLength={10}
                        value={sectionForm.section_name}
                        onChange={(e) =>
                          setSectionForm((p) => ({ ...p, section_name: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sec-cap">Capacity</Label>
                      <Input
                        id="sec-cap"
                        type="number"
                        min={1}
                        value={sectionForm.capacity}
                        onChange={(e) =>
                          setSectionForm((p) => ({ ...p, capacity: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="sec-room">Room Number</Label>
                      <Input
                        id="sec-room"
                        placeholder="e.g. B-104"
                        maxLength={20}
                        value={sectionForm.room_no}
                        onChange={(e) => setSectionForm((p) => ({ ...p, room_no: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sec-teacher">Class Teacher</Label>
                      <select
                        id="sec-teacher"
                        value={sectionForm.class_teacher_id}
                        onChange={(e) =>
                          setSectionForm((p) => ({ ...p, class_teacher_id: e.target.value }))
                        }
                        className="w-full h-9 rounded-lg border border-input bg-background px-2 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {staffList.map((st: any) => (
                          <option key={st.staff_id || st.id} value={st.staff_id || st.id}>
                            {st.full_name ||
                              `${st.first_name || ''} ${st.last_name || ''}`.trim() ||
                              st.email}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving}
                      onClick={() =>
                        setSectionForm({
                          academic_year_grade_id: '',
                          section_name: '',
                          room_no: '',
                          capacity: '40',
                          class_teacher_id: '',
                        })
                      }
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={saving || yearGrades.length === 0}
                      className="flex-1"
                    >
                      Create Section
                    </Button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleBulkCreateSections} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="bulk-offering">Grade Offering</Label>
                    <select
                      id="bulk-offering"
                      value={bulkForm.academic_year_grade_id}
                      onChange={(e) =>
                        setBulkForm((p) => ({ ...p, academic_year_grade_id: e.target.value }))
                      }
                      className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-sm"
                    >
                      <option value="">-- Select Grade Offering --</option>
                      {yearGrades.map((yg) => (
                        <option key={yg.academic_year_grade_id} value={yg.academic_year_grade_id}>
                          {yg.grade_name || yg.grade_code} ({(yg.sections || []).length} existing)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="bulk-count">Number of Sections</Label>
                      <Input
                        id="bulk-count"
                        type="number"
                        min={1}
                        max={50}
                        value={bulkForm.count}
                        onChange={(e) => setBulkForm((p) => ({ ...p, count: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="bulk-cap">Default Capacity</Label>
                      <Input
                        id="bulk-cap"
                        type="number"
                        min={1}
                        value={bulkForm.capacity}
                        onChange={(e) => setBulkForm((p) => ({ ...p, capacity: e.target.value }))}
                      />
                    </div>
                  </div>

                  {bulkForm.academic_year_grade_id && (
                    <div className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-foreground">
                          Generated Sections Preview
                        </span>
                        <span className="text-muted-foreground">
                          {getExistingNamesForOffering(bulkForm.academic_year_grade_id).length > 0
                            ? `Existing: ${getExistingNamesForOffering(bulkForm.academic_year_grade_id).join(', ')}`
                            : 'No existing sections'}
                        </span>
                      </div>
                      {bulkPreviewNames.length > 0 ? (
                        <div className="max-h-44 overflow-y-auto rounded-md border border-border/60 bg-background">
                          <table className="w-full text-xs">
                            <thead className="bg-muted/50 text-muted-foreground">
                              <tr>
                                <th className="px-2.5 py-1.5 text-left font-medium">Grade</th>
                                <th className="px-2.5 py-1.5 text-left font-medium">Section</th>
                                <th className="px-2.5 py-1.5 text-right font-medium">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                              {bulkPreviewNames.map((name) => {
                                const selectedOffering = yearGrades.find(
                                  (yg) =>
                                    yg.academic_year_grade_id === bulkForm.academic_year_grade_id,
                                );
                                return (
                                  <tr key={name}>
                                    <td className="px-2.5 py-1.5 font-medium">
                                      {selectedOffering?.grade_name ||
                                        selectedOffering?.grade_code ||
                                        'Grade'}
                                    </td>
                                    <td className="px-2.5 py-1.5 font-bold text-indigo-600">
                                      {name}
                                    </td>
                                    <td className="px-2.5 py-1.5 text-right">
                                      <Badge
                                        variant="outline"
                                        className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                                      >
                                        New
                                      </Badge>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground">
                          Enter a valid count (1–50) to preview generated section names.
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving}
                      onClick={() =>
                        setBulkForm({ academic_year_grade_id: '', count: '4', capacity: '40' })
                      }
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={
                        saving ||
                        yearGrades.length === 0 ||
                        !bulkForm.academic_year_grade_id ||
                        bulkPreviewNames.length === 0
                      }
                      className="flex-1"
                    >
                      Create {bulkPreviewNames.length || ''} Sections
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold">Configured Sections</CardTitle>
                  <CardDescription>
                    {sectionSummary.total} section(s) · {sectionSummary.active} active ·{' '}
                    {sectionSummary.students} enrolled student(s)
                  </CardDescription>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  aria-label="Filter sections by grade"
                  value={gradeFilter}
                  onChange={(e) => setGradeFilter(e.target.value)}
                  className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="">All Grades</option>
                  {yearGrades.map((yg) => (
                    <option key={yg.academic_year_grade_id} value={yg.academic_year_grade_id}>
                      {yg.grade_name || yg.grade_code}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter sections by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="inactive">Inactive Only</option>
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                  <Input
                    aria-label="Search sections"
                    placeholder="Search section, room, teacher..."
                    value={sectionSearch}
                    onChange={(e) => setSectionSearch(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {filteredSections.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  {loading ? 'Loading sections...' : 'No sections found for the selected filters.'}
                </div>
              ) : (
                filteredSections.map((sec) => {
                  const isEditing = editingSectionId === sec.section_id;
                  const isConfirmingDelete = confirmDeleteId === sec.section_id;

                  return (
                    <div
                      key={sec.section_id}
                      className="p-3.5 rounded-xl border border-border/70 space-y-2.5"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm">
                              {sec.grade_name || 'Grade'} — Section {sec.section_name}
                            </span>
                            <Badge
                              variant="outline"
                              className={getAcademicStatusBadgeClass(
                                sec.is_active ? 'active' : 'draft',
                              )}
                            >
                              {sec.is_active ? 'Active' : 'Inactive'}
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5">
                            Students: {sec.student_count ?? 0}
                            {sec.capacity ? ` / ${sec.capacity}` : ''} · Room: {sec.room_no || '—'}{' '}
                            · Class Teacher:{' '}
                            <span className="font-semibold text-foreground">
                              {sec.class_teacher_name || 'Unassigned'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {staffList.length > 0 ? (
                            <select
                              aria-label={`Assign class teacher for Section ${sec.section_name}`}
                              value={sec.class_teacher_id || ''}
                              disabled={saving}
                              onChange={(e) => handleAssignTeacher(sec.section_id, e.target.value)}
                              className="h-8 rounded-lg border border-input bg-background px-2 text-xs max-w-[170px]"
                            >
                              <option value="">Unassigned</option>
                              {staffList.map((st: any) => (
                                <option key={st.staff_id || st.id} value={st.staff_id || st.id}>
                                  {st.full_name ||
                                    `${st.first_name || ''} ${st.last_name || ''}`.trim() ||
                                    st.email}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              No active staff
                            </span>
                          )}
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={saving}
                            onClick={() =>
                              isEditing ? setEditingSectionId(null) : handleStartEdit(sec)
                            }
                            title="Edit section"
                          >
                            <Pencil className="w-4 h-4 text-slate-600" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={saving}
                            onClick={() => handleToggleActive(sec)}
                            title={sec.is_active ? 'Deactivate section' : 'Activate section'}
                          >
                            <Power
                              className={`w-4 h-4 ${sec.is_active ? 'text-amber-600' : 'text-emerald-600'}`}
                            />
                          </Button>
                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={saving}
                                onClick={() =>
                                  handleDeleteSection(sec.section_id, sec.section_name)
                                }
                                className="h-7 px-2 text-xs"
                              >
                                Confirm
                              </Button>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={saving}
                                onClick={() => setConfirmDeleteId(null)}
                                title="Cancel delete"
                              >
                                <X className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              disabled={saving}
                              onClick={() => setConfirmDeleteId(sec.section_id)}
                              title="Delete section"
                            >
                              <Trash2 className="w-4 h-4 text-red-500" />
                            </Button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-2 border-t border-border/60 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                          <div className="space-y-1">
                            <Label className="text-[11px]">Section Name</Label>
                            <Input
                              value={editForm.section_name}
                              maxLength={10}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, section_name: e.target.value }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px]">Room No</Label>
                            <Input
                              value={editForm.room_no}
                              maxLength={20}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, room_no: e.target.value }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px]">Capacity</Label>
                            <Input
                              type="number"
                              min={1}
                              value={editForm.capacity}
                              onChange={(e) =>
                                setEditForm((p) => ({ ...p, capacity: e.target.value }))
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              disabled={saving}
                              onClick={() => handleSaveEdit(sec.section_id)}
                              className="h-8 flex-1 text-xs"
                            >
                              <Check className="w-3.5 h-3.5 mr-1" />
                              Save
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={saving}
                              onClick={() => setEditingSectionId(null)}
                              className="h-8 text-xs"
                            >
                              Cancel
                            </Button>
                          </div>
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

      {activeTab === 'offerings' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold">Map Grade to Academic Year</CardTitle>
              <CardDescription>Enable a master grade for admissions and teaching.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateOffering} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="off-grade">Master Grade</Label>
                  <select
                    id="off-grade"
                    value={offeringForm.grade_id}
                    onChange={(e) => setOfferingForm((p) => ({ ...p, grade_id: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-sm"
                  >
                    <option value="">-- Select Grade --</option>
                    {(Array.isArray(grades) ? grades : []).map((g) => (
                      <option key={g.grade_id} value={g.grade_id}>
                        {g.grade_name} ({g.grade_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="off-cap">Intake Capacity</Label>
                  <Input
                    id="off-cap"
                    type="number"
                    min={1}
                    value={offeringForm.intake_capacity}
                    onChange={(e) =>
                      setOfferingForm((p) => ({ ...p, intake_capacity: e.target.value }))
                    }
                  />
                </div>
                <Button type="submit" disabled={saving || !selectedYearId} className="w-full">
                  Add Grade Offering
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base font-bold">Year Grade Offerings</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {yearGrades.length === 0 ? (
                <div className="col-span-full py-10 text-center text-sm text-muted-foreground">
                  No grade offerings mapped to the selected academic year.
                </div>
              ) : (
                yearGrades.map((yg) => (
                  <div
                    key={yg.academic_year_grade_id}
                    className="p-3.5 rounded-xl border border-border/70 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-sm">{yg.grade_name || yg.grade_code}</div>
                      <div className="text-xs text-muted-foreground">
                        Intake: {yg.intake_capacity ?? 'Unlimited'} · {(yg.sections || []).length}{' '}
                        section(s)
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={getAcademicStatusBadgeClass(yg.is_active ? 'active' : 'draft')}
                    >
                      {yg.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default GradesAndSectionsPage;
