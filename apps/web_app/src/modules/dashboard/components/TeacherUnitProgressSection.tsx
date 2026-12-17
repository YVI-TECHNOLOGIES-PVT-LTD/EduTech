import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiClient } from '../../../lib/api-client';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Clock,
  Edit3,
  Layers,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { DashboardSection } from '@/components/dashboard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const UNIT_STATUS_OPTIONS = [
  { value: 'NOT_STARTED', label: 'Not Started' },
  { value: 'ONGOING', label: 'Ongoing' },
  { value: 'PARTIALLY_COMPLETED', label: 'Partially Completed' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'ON_HOLD', label: 'On Hold' },
  { value: 'NOT_APPLICABLE', label: 'Not Applicable' },
] as const;

type UnitStatusOption = (typeof UNIT_STATUS_OPTIONS)[number]['value'];

interface TeacherAssignmentItem {
  faculty_assignment_id: string;
  academic_year_id: string;
  academic_year_name: string;
  grade_id: string;
  grade_name: string;
  section_id: string;
  section_name: string;
  academic_year_grade_subject_id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  assignment_role: string;
}

interface TeacherUnitItem {
  curriculum_unit_id: string;
  curriculum_plan_id: string;
  plan_title: string;
  faculty_assignment_id: string;
  academic_year_id: string;
  academic_year_name: string;
  grade_id: string;
  grade_name: string;
  section_id: string;
  section_name: string;
  academic_year_grade_subject_id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  sequence_number: number;
  unit_code: string | null;
  unit_title: string;
  unit_description: string | null;
  planned_start_date: string | null;
  planned_end_date: string | null;
  planned_duration_periods: number | null;
  outcomes_count: number;
  authored_lesson_plans_count: number;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
  persisted_status: string;
  persisted_remarks: string | null;
}

interface UnitHistoryItem {
  history_id: string;
  previous_status: string | null;
  new_status: string;
  remarks: string | null;
  changed_at: string;
  users?: {
    user_id: string;
    full_name: string | null;
    email: string | null;
  } | null;
}

const STATUS_BADGE_MAP: Record<string, { label: string; className: string }> = {
  NOT_STARTED: {
    label: 'Not Started',
    className:
      'border-slate-300 bg-slate-50 text-slate-700 dark:bg-slate-900/40 dark:text-slate-300',
  },
  ONGOING: {
    label: 'Ongoing',
    className: 'border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  },
  PARTIALLY_COMPLETED: {
    label: 'Partially Completed',
    className:
      'border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  },
  COMPLETED: {
    label: 'Completed',
    className:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  ON_HOLD: {
    label: 'On Hold',
    className:
      'border-orange-300 bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300',
  },
  NOT_APPLICABLE: {
    label: 'Not Applicable',
    className: 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:bg-zinc-900/40 dark:text-zinc-400',
  },
};

interface TeacherUnitProgressPayload {
  teacher_staff_id: string;
  assignments: TeacherAssignmentItem[];
  units: TeacherUnitItem[];
  summary: {
    assigned_subjects_count: number;
    assigned_sections_count: number;
    total_units: number;
    completed_units: number | null;
    ongoing_units: number | null;
    not_started_units: number | null;
    coverage_percent: number | null;
  };
  persistence_capability: {
    persistence_supported: boolean;
    section_scoped_progress_supported: boolean;
    audit_history_supported: boolean;
    supported_statuses: string[];
    unsupported_statuses: string[];
    limitation_reason: string | null;
  };
}

interface Props {
  staffId?: string | null;
}

export const TeacherUnitProgressSection: React.FC<Props> = ({ staffId }) => {
  const [payload, setPayload] = useState<TeacherUnitProgressPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedYearId, setSelectedYearId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedAygsId, setSelectedAygsId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Update Panel State
  const [editingUnit, setEditingUnit] = useState<TeacherUnitItem | null>(null);
  const [newStatus, setNewStatus] = useState<UnitStatusOption>('ONGOING');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [unitHistory, setUnitHistory] = useState<UnitHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const fetchUnitProgress = async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = {};
      if (staffId) params.staff_id = staffId;
      if (selectedYearId) params.academic_year_id = selectedYearId;
      if (selectedSectionId) params.section_id = selectedSectionId;
      if (selectedAygsId) params.academic_year_grade_subject_id = selectedAygsId;

      const res = await apiClient.get('/v1/academic/teacher/unit-progress', { params });
      setPayload(res.data?.data || null);
    } catch (err: any) {
      setError(
        err?.response?.data?.message || err?.message || 'Unable to load assigned syllabus units.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUnitProgress();
  }, [staffId, selectedYearId, selectedSectionId, selectedAygsId]);

  const academicYears = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of payload?.assignments || []) {
      if (a.academic_year_id) map.set(a.academic_year_id, a.academic_year_name);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [payload?.assignments]);

  const sections = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of payload?.assignments || []) {
      if (selectedYearId && a.academic_year_id !== selectedYearId) continue;
      map.set(a.section_id, `${a.grade_name} - ${a.section_name}`);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [payload?.assignments, selectedYearId]);

  const subjects = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of payload?.assignments || []) {
      if (selectedYearId && a.academic_year_id !== selectedYearId) continue;
      if (selectedSectionId && a.section_id !== selectedSectionId) continue;
      map.set(a.academic_year_grade_subject_id, `${a.subject_name} (${a.subject_code})`);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [payload?.assignments, selectedYearId, selectedSectionId]);

  const filteredUnits = useMemo(() => {
    const list = payload?.units || [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.unit_title.toLowerCase().includes(q) ||
        (u.unit_description || '').toLowerCase().includes(q) ||
        u.subject_name.toLowerCase().includes(q) ||
        u.section_name.toLowerCase().includes(q),
    );
  }, [payload?.units, searchTerm]);

  const handleOpenEditModal = async (unit: TeacherUnitItem) => {
    setEditingUnit(unit);
    setSaveError(null);
    setRemarks(unit.persisted_remarks || '');
    setNewStatus((unit.persisted_status as UnitStatusOption) || 'NOT_STARTED');
    setUnitHistory([]);
    setHistoryLoading(true);
    try {
      const res = await apiClient.get(
        `/v1/academic/teacher/unit-progress/${unit.curriculum_unit_id}/history`,
        {
          params: {
            ...(staffId ? { staff_id: staffId } : {}),
            section_id: unit.section_id,
            academic_year_grade_subject_id: unit.academic_year_grade_subject_id,
          },
        },
      );
      setUnitHistory(res.data?.data || []);
    } catch {
      setUnitHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSaveUnitProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await apiClient.put(
        '/v1/academic/teacher/unit-progress',
        {
          curriculum_unit_id: editingUnit.curriculum_unit_id,
          section_id: editingUnit.section_id,
          academic_year_grade_subject_id: editingUnit.academic_year_grade_subject_id,
          status: newStatus,
          remarks: remarks.trim() || null,
        },
        staffId ? { params: { staff_id: staffId } } : undefined,
      );
      await fetchUnitProgress();
      setEditingUnit(null);
    } catch (err: any) {
      setSaveError(
        err?.response?.data?.message || err?.message || 'Unit progress could not be saved.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardSection
      title="Unit & Syllabus Progress"
      description="Track and update section-wise syllabus unit completion and teaching remarks."
      action={
        <Button variant="outline" size="sm" onClick={fetchUnitProgress} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Units
        </Button>
      }
    >
      {/* Persistence Capability Notice (only shown if persistence is disabled) */}
      {payload && !payload.persistence_capability.persistence_supported && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold">Unit Progress Persistence Unavailable</div>
            <p className="mt-0.5 text-[11px] opacity-90">
              {payload.persistence_capability.limitation_reason}
            </p>
          </div>
        </div>
      )}

      {/* Summary Strip */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-[11px] font-medium text-muted-foreground">Assigned Subjects</div>
          <div className="mt-1 text-xl font-bold">
            {payload?.summary.assigned_subjects_count ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-[11px] font-medium text-muted-foreground">Assigned Sections</div>
          <div className="mt-1 text-xl font-bold">
            {payload?.summary.assigned_sections_count ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-[11px] font-medium text-muted-foreground">Total Syllabus Units</div>
          <div className="mt-1 text-xl font-bold">{payload?.summary.total_units ?? 0}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-[11px] font-medium text-muted-foreground">Subject Coverage</div>
          <div className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {payload?.summary.coverage_percent !== null &&
            payload?.summary.coverage_percent !== undefined
              ? `${payload.summary.coverage_percent}%`
              : '—'}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {payload?.summary.completed_units ?? 0} completed ·{' '}
            {payload?.summary.ongoing_units ?? 0} ongoing
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
        <select
          aria-label="Academic Year"
          value={selectedYearId}
          onChange={(e) => {
            setSelectedYearId(e.target.value);
            setSelectedSectionId('');
            setSelectedAygsId('');
          }}
          className="h-9 rounded-lg border border-input bg-background px-3 text-xs"
        >
          <option value="">All Academic Years</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Class and Section"
          value={selectedSectionId}
          onChange={(e) => {
            setSelectedSectionId(e.target.value);
            setSelectedAygsId('');
          }}
          className="h-9 rounded-lg border border-input bg-background px-3 text-xs"
        >
          <option value="">All Assigned Sections</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Subject"
          value={selectedAygsId}
          onChange={(e) => setSelectedAygsId(e.target.value)}
          className="h-9 rounded-lg border border-input bg-background px-3 text-xs"
        >
          <option value="">All Assigned Subjects</option>
          {subjects.map((sub) => (
            <option key={sub.id} value={sub.id}>
              {sub.label}
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search units..."
            className="h-9 w-full rounded-lg border border-input bg-background pl-8 pr-3 text-xs"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 text-xs text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={fetchUnitProgress}>
            Retry
          </Button>
        </div>
      ) : filteredUnits.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
          <BookOpen className="mx-auto mb-2 h-7 w-7 opacity-40" />
          No published syllabus units found for your current assignment filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredUnits.map((unit) => (
            <div
              key={`${unit.faculty_assignment_id}-${unit.curriculum_unit_id}`}
              className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Unit {unit.sequence_number}
                  </Badge>
                  <span className="text-sm font-semibold">{unit.unit_title}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    {unit.grade_name} - {unit.section_name} · {unit.subject_name}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`text-[10px] ${
                      STATUS_BADGE_MAP[unit.persisted_status]?.className ||
                      STATUS_BADGE_MAP.NOT_STARTED.className
                    }`}
                  >
                    {STATUS_BADGE_MAP[unit.persisted_status]?.label || unit.persisted_status}
                  </Badge>
                </div>

                {unit.unit_description && (
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {unit.unit_description}
                  </p>
                )}

                {unit.persisted_remarks && (
                  <p className="text-[11px] text-foreground/80 italic">
                    Remarks: {unit.persisted_remarks}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {unit.planned_start_date || '—'} to {unit.planned_end_date || '—'}
                  </span>
                  {unit.planned_duration_periods !== null && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {unit.planned_duration_periods} periods
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Layers className="h-3 w-3" />
                    {unit.authored_lesson_plans_count} lesson plan(s) · {unit.outcomes_count}{' '}
                    outcome(s)
                  </span>
                </div>
              </div>

              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => handleOpenEditModal(unit)}
              >
                <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                Update Progress
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Update Panel Modal (portaled to document.body so it centers cleanly in the viewport) */}
      {editingUnit &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h3 className="text-sm font-bold">
                    {/^unit\s+\d+/i.test(editingUnit.unit_title.trim())
                      ? editingUnit.unit_title
                      : `Unit ${editingUnit.sequence_number}: ${editingUnit.unit_title}`}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {editingUnit.grade_name} - {editingUnit.section_name} ·{' '}
                    {editingUnit.subject_name} ({editingUnit.academic_year_name})
                  </p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0"
                  onClick={() => setEditingUnit(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <form onSubmit={handleSaveUnitProgress} className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium">Unit Progress Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as UnitStatusOption)}
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs"
                  >
                    {UNIT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-medium">Teacher Remarks</label>
                  <textarea
                    rows={3}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional teaching progress notes..."
                    className="w-full rounded-lg border border-input bg-background p-2.5 text-xs"
                  />
                </div>

                {saveError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-[11px] text-rose-700">
                    {saveError}
                  </div>
                )}

                {/* Audit History */}
                <div className="border-t border-border pt-2.5">
                  <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground">
                    Status Change History
                  </div>
                  {historyLoading ? (
                    <div className="text-[11px] text-muted-foreground">Loading history...</div>
                  ) : unitHistory.length === 0 ? (
                    <div className="text-[11px] text-muted-foreground">
                      No status updates recorded yet.
                    </div>
                  ) : (
                    <div className="max-h-28 space-y-1.5 overflow-y-auto pr-1">
                      {unitHistory.map((h) => (
                        <div
                          key={h.history_id}
                          className="rounded-md border border-border/60 bg-muted/30 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2 font-medium">
                            <span>
                              {h.previous_status ? `${h.previous_status} → ` : ''}
                              {h.new_status}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {new Date(h.changed_at).toLocaleString()}
                            </span>
                          </div>
                          {h.remarks && (
                            <div className="mt-0.5 text-[10px] text-muted-foreground">
                              {h.remarks}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingUnit(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Progress'}
                  </Button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </DashboardSection>
  );
};
