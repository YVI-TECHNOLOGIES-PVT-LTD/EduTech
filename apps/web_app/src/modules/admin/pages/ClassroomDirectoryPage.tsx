import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers,
  Presentation,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  Users,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { PageContainer, PageHeader } from '@/components/layout/PageLayout';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AssignmentCompletenessStatus,
  useGetClassroomDirectoryQuery,
} from '@/api/classroomDirectory.api';

function completenessBadge(status: AssignmentCompletenessStatus) {
  switch (status) {
    case 'COMPLETE':
      return (
        <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-200 text-[10px] font-bold">
          Complete
        </Badge>
      );
    case 'PARTIAL':
      return (
        <Badge className="bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 text-[10px] font-bold">
          Partial
        </Badge>
      );
    case 'UNASSIGNED':
      return (
        <Badge className="bg-red-100 text-red-900 border border-red-300 dark:bg-red-950/40 dark:text-red-200 text-[10px] font-bold">
          Unassigned
        </Badge>
      );
  }
}

export const ClassroomDirectoryPage: React.FC = () => {
  const navigate = useNavigate();

  const [academicYearId, setAcademicYearId] = useState<string>('');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');

  const { data, isLoading, isFetching, isError, refetch } = useGetClassroomDirectoryQuery({
    academicYearId: academicYearId || undefined,
    gradeId: gradeFilter !== 'ALL' ? gradeFilter : undefined,
    sectionId: sectionFilter !== 'ALL' ? sectionFilter : undefined,
    search: search.trim() || undefined,
  });

  const availableSections = useMemo(() => {
    if (!data?.groups) return [];
    return data.groups.flatMap((g) =>
      g.sections.map((s) => ({
        sectionId: s.sectionId,
        label: `${g.gradeName} – Section ${s.sectionName}`,
      })),
    );
  }, [data?.groups]);

  const effectiveYearId = academicYearId || data?.selectedAcademicYear?.academicYearId || '';

  return (
    <PageContainer data-testid="classroom-directory-page">
      <PageHeader
        title="Classroom Directory"
        description="Explore classes, sections, students, subjects and teaching assignments."
        badge={
          <Badge variant="secondary" className="text-[10px] font-bold uppercase tracking-wider">
            People &amp; Academics
          </Badge>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="rounded-xl gap-2 text-xs font-bold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        }
      />

      <div className="space-y-6">
        {/* Filters Bar */}
        <Card className="p-4 rounded-2xl border-border bg-card">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
            <div className="lg:col-span-3">
              <Select
                value={effectiveYearId}
                onValueChange={(val) => {
                  setAcademicYearId(val);
                  setGradeFilter('ALL');
                  setSectionFilter('ALL');
                }}
              >
                <SelectTrigger className="rounded-xl" aria-label="Academic Year">
                  <SelectValue placeholder="Select Academic Year" />
                </SelectTrigger>
                <SelectContent>
                  {(data?.academicYears || []).map((y) => (
                    <SelectItem key={y.academicYearId} value={y.academicYearId}>
                      {y.name} ({y.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="lg:col-span-3">
              <Select
                value={gradeFilter}
                onValueChange={(val) => {
                  setGradeFilter(val);
                  setSectionFilter('ALL');
                }}
              >
                <SelectTrigger className="rounded-xl" aria-label="Filter by Grade">
                  <SelectValue placeholder="All Grades / Classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Grades / Classes</SelectItem>
                  {(data?.grades || []).map((g) => (
                    <SelectItem key={g.gradeId} value={g.gradeId}>
                      {g.gradeName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="lg:col-span-3">
              <Select value={sectionFilter} onValueChange={setSectionFilter}>
                <SelectTrigger className="rounded-xl" aria-label="Filter by Section">
                  <SelectValue placeholder="All Sections" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Sections</SelectItem>
                  {availableSections.map((s) => (
                    <SelectItem key={s.sectionId} value={s.sectionId}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="lg:col-span-3 relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search class, section, teacher..."
                className="pl-9 rounded-xl"
              />
            </div>
          </div>
        </Card>

        {/* Live Summary Statistics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
          {[
            {
              label: 'Total Classes',
              value: data?.summary.totalClasses ?? 0,
              icon: Layers,
              tone: 'text-foreground',
            },
            {
              label: 'Total Sections',
              value: data?.summary.totalSections ?? 0,
              icon: Presentation,
              tone: 'text-foreground',
            },
            {
              label: 'Enrolled Students',
              value: data?.summary.totalEnrolledStudents ?? 0,
              icon: GraduationCap,
              tone: 'text-emerald-700 dark:text-emerald-400',
            },
            {
              label: 'Total Subjects',
              value: data?.summary.totalSubjects ?? 0,
              icon: BookOpen,
              tone: 'text-foreground',
            },
            {
              label: 'Assigned Teachers',
              value: data?.summary.totalAssignedTeachers ?? 0,
              icon: UserCheck,
              tone: 'text-blue-700 dark:text-blue-400',
            },
            {
              label: 'No Class Teacher',
              value: data?.summary.sectionsWithoutClassTeachers ?? 0,
              icon: UserX,
              tone:
                (data?.summary.sectionsWithoutClassTeachers ?? 0) > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400',
            },
            {
              label: 'Unassigned Subjects',
              value: data?.summary.subjectsWithoutAssignedTeachers ?? 0,
              icon: AlertTriangle,
              tone:
                (data?.summary.subjectsWithoutAssignedTeachers ?? 0) > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400',
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label} className="p-4 rounded-2xl border-border bg-card space-y-1.5">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-[11px] font-bold uppercase tracking-wider leading-tight">
                    {stat.label}
                  </span>
                  <Icon className="w-4 h-4 shrink-0 opacity-75" />
                </div>
                <div className={`text-2xl font-extrabold ${stat.tone}`}>
                  {isLoading ? '—' : stat.value}
                </div>
              </Card>
            );
          })}
        </div>

        {/* Classroom Listing Grouped by Grade */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Card key={i} className="p-5 rounded-2xl border-border bg-card h-44 animate-pulse" />
            ))}
          </div>
        ) : isError ? (
          <Card className="p-10 rounded-2xl border-destructive/40 bg-card text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
            <h2 className="text-base font-bold text-foreground">
              Failed to Load Classroom Directory
            </h2>
            <p className="text-xs text-muted-foreground">
              Unable to retrieve classes and section assignments. Please retry.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => refetch()}
              className="rounded-xl"
            >
              Retry
            </Button>
          </Card>
        ) : !data || data.groups.length === 0 ? (
          <Card className="p-10 rounded-2xl border-border bg-card text-center space-y-2">
            <Presentation className="w-8 h-8 text-muted-foreground mx-auto" />
            <h2 className="text-base font-bold text-foreground">No Classrooms Found</h2>
            <p className="text-xs text-muted-foreground">
              No active grade offerings or sections match the selected academic year and filters.
            </p>
          </Card>
        ) : (
          <div className="space-y-8">
            {data.groups.map((group) => (
              <section key={group.academicYearGradeId} className="space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-extrabold text-foreground">{group.gradeName}</h2>
                    <Badge variant="outline" className="text-[10px] font-bold">
                      {group.gradeCode}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {group.sections.length} section{group.sections.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {group.sections.map((sec) => (
                    <Card
                      key={sec.sectionId}
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/app/admin/classroom-directory/${sec.sectionId}`)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          navigate(`/app/admin/classroom-directory/${sec.sectionId}`);
                        }
                      }}
                      className="p-5 rounded-2xl border-border bg-card hover:border-[#063F40] dark:hover:border-[#E7B76A] hover:shadow-md transition-all cursor-pointer space-y-4 group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-base font-extrabold text-foreground group-hover:text-[#063F40] dark:group-hover:text-[#E7B76A] transition-colors">
                            {sec.gradeName} – Section {sec.sectionName}
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2">
                            <span>{sec.academicYearName}</span>
                            {sec.roomNo && <span>• Room {sec.roomNo}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {completenessBadge(sec.completenessStatus)}
                          <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div className="p-2.5 rounded-xl bg-muted/50 border border-border/60">
                          <div className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            <span>Students</span>
                          </div>
                          <div className="text-base font-extrabold text-foreground mt-0.5">
                            {sec.studentCount}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-muted/50 border border-border/60">
                          <div className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                            <BookOpen className="w-3 h-3" />
                            <span>Subjects</span>
                          </div>
                          <div className="text-base font-extrabold text-foreground mt-0.5">
                            {sec.configuredSubjectsCount}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-muted/50 border border-border/60">
                          <div className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Teachers</span>
                          </div>
                          <div className="text-base font-extrabold text-foreground mt-0.5">
                            {sec.assignedSubjectTeachersCount}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border/70 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground font-semibold">Class Teacher</span>
                        {sec.classTeacher ? (
                          <span className="font-bold text-foreground truncate max-w-[60%]">
                            {sec.classTeacher.fullName}
                          </span>
                        ) : (
                          <span className="font-bold text-amber-700 dark:text-amber-400">
                            Not Assigned
                          </span>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </PageContainer>
  );
};

export default ClassroomDirectoryPage;
