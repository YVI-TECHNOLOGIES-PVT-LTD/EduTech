import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiClient } from '@/lib/api-client';
import { StudentAvatar } from '../components/shared/StudentAvatar';
import { StudentStatusBadge } from '../components/shared/StudentStatusBadge';
import { StudentDocumentViewer } from '../components/documents/StudentDocumentViewer';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Skeleton } from '../../../components/ui/skeleton';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  GraduationCap,
  HeartHandshake,
  Mail,
  MapPin,
  Phone,
  Printer,
  RefreshCw,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react';

type ProfileTabId =
  | 'overview'
  | 'personal'
  | 'parents'
  | 'addresses'
  | 'emergency'
  | 'academics'
  | 'admission'
  | 'documents'
  | 'consent'
  | 'finance';

interface CompleteStudentProfile {
  student_id: string;
  org_id: string;
  permanent_student_id: string | null;
  admission_no: string | null;
  full_name: string;
  first_name: string;
  last_name: string | null;
  status: string;
  photo_url: string | null;
  campus_name: string | null;
  campus_code: string | null;
  personal: {
    full_legal_name: string;
    preferred_name: string | null;
    dob: string | null;
    gender: string | null;
    blood_group: string | null;
    nationality: string | null;
    religion: string | null;
    primary_language: string | null;
    account_email: string | null;
  };
  current_academic: any | null;
  academic_history: any[];
  all_enrollments: any[];
  parents: Array<{
    parent_id: string;
    full_name: string;
    relationship: string;
    is_primary_guardian: boolean;
    phone: string | null;
    alternate_phone: string | null;
    email: string | null;
    occupation: string | null;
    preferred_communication_method: string | null;
  }>;
  addresses: Array<{
    address_id: string;
    address_types: string[];
    is_primary: boolean;
    address_line_1: string;
    address_line_2: string | null;
    locality: string | null;
    city: string;
    district: string | null;
    state: string | null;
    postal_code: string | null;
    country: string | null;
  }>;
  emergency_contacts: Array<{
    emergency_contact_id: string;
    contact_name: string;
    relationship: string | null;
    phone: string;
    alternate_phone: string | null;
    priority: number;
    is_primary: boolean;
    pickup_authorized: boolean;
  }>;
  admission: any | null;
  documents: {
    admission_documents: any[];
    admission_completion: any | null;
    sis_documents: any[];
  };
  consents: Array<{
    consent_response_id: string;
    form_name: string;
    form_version: string | null;
    is_mandatory: boolean;
    response: string;
    responded_at: string | null;
    respondent_parent_name: string | null;
    response_notes: string | null;
  }>;
  finance: {
    authorized: boolean;
    fee_structure_name?: string | null;
    summary: any | null;
    upcoming_dues: any[];
    recent_transactions: any[];
  } | null;
  permissions: {
    can_view_finance: boolean;
    can_view_sensitive_pii: boolean;
  };
}

const formatOnboardingStatus = (status?: string | null) => {
  switch ((status || '').toLowerCase()) {
    case 'completed':
      return 'Completed';
    case 'submitted':
      return 'Submitted';
    case 'in_progress':
      return 'In Progress';
    case 'locked':
      return 'Locked';
    case 'not_started':
    default:
      return 'Not Started';
  }
};

const formatDisplayDate = (val?: string | null) => {
  if (!val) return 'Not Provided';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString();
};

const formatCurrency = (val?: number | null) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '₹0.00';
  return `₹${Number(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const FieldRow = ({ label, value }: { label: string; value?: string | null }) => (
  <div>
    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
      {label}
    </span>
    <span className="text-sm font-semibold text-foreground mt-0.5 block">
      {value && String(value).trim().length > 0 ? value : 'Not Provided'}
    </span>
  </div>
);

export function StudentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<CompleteStudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTabId>('overview');

  const [signedDocs, setSignedDocs] = useState<
    Array<{
      id: string;
      document_type: string;
      file_url: string;
      status: 'pending' | 'verified' | 'rejected';
      remarks?: string;
    }>
  >([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<CompleteStudentProfile>(`/v1/students/${id}/profile`);
      setProfile(res.data);
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          err?.message ||
          'Unable to load student profile. Please verify your permissions.',
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const loadSignedDocuments = useCallback(async () => {
    if (!id || !profile) return;
    setDocsLoading(true);
    setDocsError(null);
    try {
      const admissionDocs = (profile.documents?.admission_documents || []).filter(
        (d: any) => d.document_id,
      );
      const sisDocs = (profile.documents?.sis_documents || []).filter((d: any) => d.document_id);
      const combined = new Map<string, any>();
      for (const d of admissionDocs) combined.set(d.document_id, d);
      for (const d of sisDocs) {
        if (!combined.has(d.document_id)) combined.set(d.document_id, d);
      }

      const resolved = await Promise.all(
        Array.from(combined.values()).map(async (d: any) => {
          let fileUrl = '';
          try {
            const signedRes = await apiClient.get<any>(
              `/v1/students/${id}/documents/${d.document_id}/signed-url`,
            );
            fileUrl = signedRes.data?.data?.signed_url || signedRes.data?.signed_url || '';
          } catch {
            fileUrl = '';
          }
          return {
            id: d.document_id,
            document_type: d.document_name || 'Document',
            file_url: fileUrl,
            status: (d.verify_status === 'verified' || d.verify_status === 'rejected'
              ? d.verify_status
              : 'pending') as 'pending' | 'verified' | 'rejected',
            remarks: d.verification_remarks || undefined,
          };
        }),
      );
      setSignedDocs(resolved);
    } catch (err: any) {
      setDocsError(
        err?.response?.data?.error || err?.message || 'Failed to load document previews.',
      );
    } finally {
      setDocsLoading(false);
    }
  }, [id, profile]);

  useEffect(() => {
    if (activeTab === 'documents' && profile) {
      loadSignedDocuments();
    }
  }, [activeTab, profile, loadSignedDocuments]);

  const handleVerifyDocument = async (
    docId: string,
    status: 'verified' | 'rejected',
    remark: string,
  ) => {
    setDocsError(null);
    try {
      await apiClient.patch(`/v1/students/documents/${docId}/verify`, {
        verify_status: status,
        verification_remarks: remark || undefined,
      });
      await loadProfile();
    } catch (err: any) {
      setDocsError(err?.response?.data?.error || err?.message || 'Document verification failed.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="p-6 rounded-2xl border-rose-200 bg-rose-50/40 space-y-4">
          <div className="flex items-start gap-3 text-rose-800">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold">Unable to Open Student Profile</h2>
              <p className="text-xs mt-1">{error || 'Student record could not be loaded.'}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate('/app/students')}>
              <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Student Directory
            </Button>
            <Button size="sm" onClick={loadProfile}>
              <RefreshCw className="w-4 h-4 mr-1.5" /> Retry
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const tabs: Array<{ id: ProfileTabId; label: string; icon: React.ComponentType<any> }> = [
    { id: 'overview', label: 'Overview', icon: User },
    { id: 'personal', label: 'Personal Information', icon: User },
    { id: 'parents', label: 'Parents & Guardians', icon: Users },
    { id: 'addresses', label: 'Addresses', icon: MapPin },
    { id: 'emergency', label: 'Emergency Contacts', icon: ShieldAlert },
    { id: 'academics', label: 'Academic History', icon: GraduationCap },
    { id: 'admission', label: 'Admission Details', icon: BookOpen },
    { id: 'documents', label: 'Documents', icon: FileText },
    { id: 'consent', label: 'Consent', icon: HeartHandshake },
    ...(profile.permissions.can_view_finance
      ? [{ id: 'finance' as const, label: 'Finance', icon: CreditCard }]
      : []),
  ];

  const cur = profile.current_academic;

  return (
    <div className="space-y-6 pb-8 print:p-0">
      {/* Top Navigation & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/app/students')}
            className="rounded-xl"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Student Directory
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {profile.admission?.application_id && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                navigate(`/app/admissions/review?appId=${profile.admission.application_id}`)
              }
            >
              <FileText className="w-4 h-4 mr-1.5" /> View Admission File
            </Button>
          )}
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4 mr-1.5" /> Print Profile
          </Button>
        </div>
      </div>

      {/* Profile Header */}
      <Card className="p-6 rounded-2xl border-border bg-card shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center gap-6">
          <StudentAvatar
            firstName={profile.first_name}
            lastName={profile.last_name || ''}
            photoUrl={profile.photo_url || undefined}
            className="w-20 h-20 shrink-0 text-xl"
          />

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-black text-foreground tracking-tight">
                {profile.full_name || 'Student'}
              </h1>
              <StudentStatusBadge status={profile.status} />
              {profile.campus_name && (
                <Badge variant="outline" className="text-xs gap-1">
                  <Building2 className="w-3 h-3" /> {profile.campus_name}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-1">
              <FieldRow
                label="Permanent Student ID"
                value={profile.permanent_student_id || 'Not Assigned'}
              />
              <FieldRow label="Admission Number" value={profile.admission_no || 'Not Assigned'} />
              <FieldRow
                label="Roll Number"
                value={cur?.roll_number ? String(cur.roll_number) : 'Not Assigned'}
              />
              <FieldRow label="Academic Year" value={cur?.academic_year_name || 'Not Assigned'} />
              <FieldRow label="Grade / Class" value={cur?.grade_name || 'Not Assigned'} />
              <FieldRow label="Section" value={cur?.section_name || 'Not Assigned'} />
            </div>
          </div>
        </div>
      </Card>

      {/* Responsive Tabs */}
      <div className="border-b border-border flex gap-1.5 overflow-x-auto pb-1 print:hidden">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-t-lg border-b-2 text-xs font-bold transition-colors shrink-0 ${
                isActive
                  ? 'border-primary text-primary bg-primary/5'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="p-5 rounded-2xl border-border bg-card space-y-4 lg:col-span-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Student Summary
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <FieldRow label="Full Legal Name" value={profile.personal.full_legal_name} />
              <FieldRow label="Date of Birth" value={formatDisplayDate(profile.personal.dob)} />
              <FieldRow label="Gender" value={profile.personal.gender} />
              <FieldRow label="Nationality" value={profile.personal.nationality} />
              <FieldRow label="Blood Group" value={profile.personal.blood_group} />
              <FieldRow
                label="Enrollment Status"
                value={cur?.status ? String(cur.status).toUpperCase() : 'Not Enrolled'}
              />
              <FieldRow
                label="Primary Guardian"
                value={
                  profile.parents.find((p) => p.is_primary_guardian)?.full_name ||
                  profile.parents[0]?.full_name ||
                  'Not Provided'
                }
              />
              <FieldRow
                label="Primary Contact"
                value={
                  profile.parents.find((p) => p.is_primary_guardian)?.phone ||
                  profile.parents[0]?.phone ||
                  'Not Provided'
                }
              />
              <FieldRow
                label="Onboarding Status"
                value={formatOnboardingStatus(profile.admission?.onboarding_status)}
              />
            </div>
          </Card>

          <Card className="p-5 rounded-2xl border-border bg-card space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Quick Indicators
            </h2>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-border/60">
                <span className="text-muted-foreground">Parents / Guardians</span>
                <Badge variant="secondary">{profile.parents.length}</Badge>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-border/60">
                <span className="text-muted-foreground">Addresses Linked</span>
                <Badge variant="secondary">{profile.addresses.length}</Badge>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-border/60">
                <span className="text-muted-foreground">Emergency Contacts</span>
                <Badge variant="secondary">{profile.emergency_contacts.length}</Badge>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-border/60">
                <span className="text-muted-foreground">Consent Responses</span>
                <Badge variant="secondary">{profile.consents.length}</Badge>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-muted-foreground">Mandatory Docs Verified</span>
                <Badge variant="outline">
                  {profile.documents.admission_completion
                    ? `${profile.documents.admission_completion.verified_required} / ${profile.documents.admission_completion.total_required}`
                    : `${profile.documents.sis_documents.filter((d) => d.verify_status === 'verified').length}`}
                </Badge>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* 2. PERSONAL INFORMATION TAB */}
      {activeTab === 'personal' && (
        <Card className="p-6 rounded-2xl border-border bg-card space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">Personal Information (SIS)</h2>
            <Badge variant="outline" className="text-[10px]">
              SIS Master Record
            </Badge>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <FieldRow label="Full Legal Name" value={profile.personal.full_legal_name} />
            <FieldRow label="Preferred Name" value={profile.personal.preferred_name} />
            <FieldRow label="Date of Birth" value={formatDisplayDate(profile.personal.dob)} />
            <FieldRow label="Gender" value={profile.personal.gender} />
            <FieldRow label="Blood Group" value={profile.personal.blood_group} />
            <FieldRow label="Nationality" value={profile.personal.nationality} />
            <FieldRow label="Religion" value={profile.personal.religion} />
            <FieldRow label="Primary Language" value={profile.personal.primary_language} />
            <FieldRow label="Student Portal Email" value={profile.personal.account_email} />
          </div>
        </Card>
      )}

      {/* 3. PARENTS & GUARDIANS TAB */}
      {activeTab === 'parents' && (
        <div className="space-y-4">
          {profile.parents.length === 0 ? (
            <Card className="p-8 rounded-2xl border-dashed border-border text-center text-xs text-muted-foreground">
              No parents or guardians are currently linked to this student.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profile.parents.map((p) => (
                <Card key={p.parent_id} className="p-5 rounded-2xl border-border bg-card space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-foreground">{p.full_name}</h3>
                      <p className="text-xs text-muted-foreground capitalize">{p.relationship}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {p.is_primary_guardian && (
                        <Badge className="text-[10px]">Primary Guardian</Badge>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="flex items-center gap-2 text-foreground">
                      <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span>{p.phone || 'Not Provided'}</span>
                    </div>
                    <div className="flex items-center gap-2 text-foreground">
                      <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{p.email || 'Not Provided'}</span>
                    </div>
                    <FieldRow label="Alternate Contact" value={p.alternate_phone} />
                    <FieldRow label="Occupation" value={p.occupation} />
                    <FieldRow
                      label="Preferred Communication"
                      value={p.preferred_communication_method}
                    />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. ADDRESSES TAB */}
      {activeTab === 'addresses' && (
        <div className="space-y-4">
          {profile.addresses.length === 0 ? (
            <Card className="p-8 rounded-2xl border-dashed border-border text-center text-xs text-muted-foreground">
              No address records have been linked to this student yet.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profile.addresses.map((addr) => (
                <Card
                  key={addr.address_id}
                  className="p-5 rounded-2xl border-border bg-card space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {addr.address_types.map((t) => (
                        <Badge key={t} variant="secondary" className="text-[10px] capitalize">
                          {t} Address
                        </Badge>
                      ))}
                    </div>
                    {addr.is_primary && <Badge className="text-[10px]">Primary</Badge>}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <FieldRow label="Address Line 1" value={addr.address_line_1} />
                    <FieldRow label="Address Line 2" value={addr.address_line_2} />
                    <FieldRow label="Locality" value={addr.locality} />
                    <FieldRow label="City" value={addr.city} />
                    <FieldRow label="State" value={addr.state} />
                    <FieldRow label="Postal Code" value={addr.postal_code} />
                    <FieldRow label="Country" value={addr.country} />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. EMERGENCY CONTACTS TAB */}
      {activeTab === 'emergency' && (
        <div className="space-y-4">
          {profile.emergency_contacts.length === 0 ? (
            <Card className="p-8 rounded-2xl border-dashed border-border text-center text-xs text-muted-foreground">
              No emergency contacts recorded for this student.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profile.emergency_contacts.map((ec) => (
                <Card
                  key={ec.emergency_contact_id}
                  className="p-5 rounded-2xl border-border bg-card space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">{ec.contact_name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {ec.relationship || 'Emergency Contact'} · Priority #{ec.priority}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {ec.is_primary && <Badge className="text-[10px]">Primary Emergency</Badge>}
                      {ec.pickup_authorized && (
                        <Badge variant="outline" className="text-[10px]">
                          Pickup Authorized
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <FieldRow label="Contact Number" value={ec.phone} />
                    <FieldRow label="Alternate Contact" value={ec.alternate_phone} />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. ACADEMIC HISTORY TAB */}
      {activeTab === 'academics' && (
        <div className="space-y-6">
          <Card className="p-5 rounded-2xl border-border bg-card space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Current Academic Enrollment
            </h2>
            {cur ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <FieldRow label="Academic Year" value={cur.academic_year_name} />
                <FieldRow label="Grade / Class" value={cur.grade_name} />
                <FieldRow label="Section" value={cur.section_name || 'Not Assigned'} />
                <FieldRow label="Roll Number" value={cur.roll_number || 'Not Assigned'} />
                <FieldRow label="Permanent Student ID" value={profile.permanent_student_id} />
                <FieldRow label="Admission Number" value={profile.admission_no} />
                <FieldRow label="Enrollment Date" value={formatDisplayDate(cur.enrollment_date)} />
                <FieldRow label="Enrollment Status" value={String(cur.status).toUpperCase()} />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No active academic enrollment record found.
              </p>
            )}
          </Card>

          <Card className="p-5 rounded-2xl border-border bg-card space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Previous & Historical Enrollments ({profile.academic_history.length})
            </h2>
            {profile.academic_history.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No previous academic-year enrollments recorded.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-border text-muted-foreground uppercase text-[10px]">
                    <tr>
                      <th className="py-2 pr-4">Academic Year</th>
                      <th className="py-2 pr-4">Grade</th>
                      <th className="py-2 pr-4">Section</th>
                      <th className="py-2 pr-4">Roll No</th>
                      <th className="py-2 pr-4">Enrolled On</th>
                      <th className="py-2 pr-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {profile.academic_history.map((h) => (
                      <tr key={h.enrollment_id}>
                        <td className="py-2.5 pr-4 font-semibold">{h.academic_year_name || '—'}</td>
                        <td className="py-2.5 pr-4">{h.grade_name || '—'}</td>
                        <td className="py-2.5 pr-4">{h.section_name || 'Not Assigned'}</td>
                        <td className="py-2.5 pr-4">{h.roll_number || 'Not Assigned'}</td>
                        <td className="py-2.5 pr-4">{formatDisplayDate(h.enrollment_date)}</td>
                        <td className="py-2.5 pr-4 uppercase font-medium">{h.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 7. ADMISSION DETAILS TAB */}
      {activeTab === 'admission' && (
        <div className="space-y-4">
          {!profile.admission ? (
            <Card className="p-8 rounded-2xl border-dashed border-border text-center text-xs text-muted-foreground">
              No admission application details are linked to this student.
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-5 rounded-2xl border-border bg-card space-y-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Application & Decision
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <FieldRow
                    label="Application Number"
                    value={profile.admission.application_number}
                  />
                  <FieldRow
                    label="Application Status"
                    value={profile.admission.application_status}
                  />
                  <FieldRow
                    label="Submission Date"
                    value={formatDisplayDate(profile.admission.application_date)}
                  />
                  <FieldRow label="Admission Decision" value={profile.admission.decision_status} />
                  <FieldRow
                    label="Approval Date"
                    value={formatDisplayDate(profile.admission.decision_date)}
                  />
                  <FieldRow
                    label="Offer Response Status"
                    value={profile.admission.offer_response_status}
                  />
                  <FieldRow
                    label="Onboarding Status"
                    value={formatOnboardingStatus(profile.admission.onboarding_status)}
                  />
                  <FieldRow
                    label="Onboarding Submitted"
                    value={formatDisplayDate(profile.admission.onboarding_submitted_at)}
                  />
                  <FieldRow
                    label="Final Admission Date"
                    value={formatDisplayDate(profile.admission.admission_date)}
                  />
                  <FieldRow label="Admission Number" value={profile.admission_no} />
                </div>
              </Card>

              <Card className="p-5 rounded-2xl border-border bg-card space-y-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Previous School & Admission Fee
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <FieldRow
                    label="Previous School"
                    value={profile.admission.previous_school?.name}
                  />
                  <FieldRow
                    label="Previous Board"
                    value={profile.admission.previous_school?.board}
                  />
                  <FieldRow
                    label="Previous Grade"
                    value={profile.admission.previous_school?.grade}
                  />
                  <FieldRow
                    label="Previous School Year"
                    value={profile.admission.previous_school?.year}
                  />
                  <FieldRow
                    label="Admission Fee Status"
                    value={profile.admission.admission_fee?.payment_status}
                  />
                  <FieldRow
                    label="Admission Fee Amount"
                    value={
                      profile.admission.admission_fee
                        ? formatCurrency(profile.admission.admission_fee.amount)
                        : null
                    }
                  />
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* 8. DOCUMENTS TAB */}
      {activeTab === 'documents' && (
        <div className="space-y-4">
          {docsError && (
            <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs">
              {docsError}
            </div>
          )}
          <Card className="p-5 rounded-2xl border-border bg-card space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Document Checklist & Verification Status
            </h2>
            {profile.documents.admission_documents.length === 0 &&
            profile.documents.sis_documents.length === 0 ? (
              <p className="text-xs text-muted-foreground">No document records found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-border text-muted-foreground uppercase text-[10px]">
                    <tr>
                      <th className="py-2 pr-4">Document</th>
                      <th className="py-2 pr-4">Requirement</th>
                      <th className="py-2 pr-4">Uploaded</th>
                      <th className="py-2 pr-4">Verification Status</th>
                      <th className="py-2 pr-4">Verified By</th>
                      <th className="py-2 pr-4">Verified Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(profile.documents.admission_documents.length > 0
                      ? profile.documents.admission_documents
                      : profile.documents.sis_documents
                    ).map((doc: any) => (
                      <tr key={doc.document_type_id || doc.document_id}>
                        <td className="py-2.5 pr-4 font-semibold">{doc.document_name}</td>
                        <td className="py-2.5 pr-4">
                          {doc.is_mandatory ? 'Mandatory' : 'Optional'}
                        </td>
                        <td className="py-2.5 pr-4">{formatDisplayDate(doc.uploaded_at)}</td>
                        <td className="py-2.5 pr-4 capitalize font-medium">
                          {doc.verify_status || doc.status_label}
                        </td>
                        <td className="py-2.5 pr-4">{doc.verified_by_name || '—'}</td>
                        <td className="py-2.5 pr-4">{formatDisplayDate(doc.verified_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {docsLoading ? (
            <Skeleton className="h-40 w-full rounded-2xl" />
          ) : signedDocs.length > 0 ? (
            <StudentDocumentViewer documents={signedDocs} onVerify={handleVerifyDocument} />
          ) : null}
        </div>
      )}

      {/* 9. CONSENT TAB */}
      {activeTab === 'consent' && (
        <div className="space-y-4">
          {profile.consents.length === 0 ? (
            <Card className="p-8 rounded-2xl border-dashed border-border text-center text-xs text-muted-foreground">
              No consent responses have been submitted for this student yet.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profile.consents.map((c) => (
                <Card
                  key={c.consent_response_id}
                  className="p-5 rounded-2xl border-border bg-card space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">{c.form_name}</h3>
                      <p className="text-xs text-muted-foreground">
                        Version: {c.form_version || '1.0'} ·{' '}
                        {c.is_mandatory ? 'Mandatory' : 'Optional'}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] gap-1 uppercase">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" /> {c.response}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <FieldRow label="Responded By" value={c.respondent_parent_name} />
                    <FieldRow label="Response Date" value={formatDisplayDate(c.responded_at)} />
                  </div>
                  {c.response_notes && (
                    <p className="text-xs text-muted-foreground italic">{c.response_notes}</p>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 10. FINANCE TAB */}
      {activeTab === 'finance' && profile.permissions.can_view_finance && (
        <div className="space-y-6">
          {!profile.finance?.summary ? (
            <Card className="p-8 rounded-2xl border-dashed border-border text-center text-xs text-muted-foreground">
              No Finance fee assignment or ledger records found for this student.
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Card className="p-4 rounded-2xl border-border bg-card">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                    Total Assigned Fees
                  </span>
                  <span className="text-lg font-black text-foreground mt-1 block">
                    {formatCurrency(profile.finance.summary.net_payable_amount)}
                  </span>
                </Card>
                <Card className="p-4 rounded-2xl border-border bg-card">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                    Paid Amount
                  </span>
                  <span className="text-lg font-black text-emerald-600 mt-1 block">
                    {formatCurrency(profile.finance.summary.total_paid_amount)}
                  </span>
                </Card>
                <Card className="p-4 rounded-2xl border-border bg-card">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                    Outstanding Amount
                  </span>
                  <span className="text-lg font-black text-rose-600 mt-1 block">
                    {formatCurrency(profile.finance.summary.outstanding_balance)}
                  </span>
                </Card>
                <Card className="p-4 rounded-2xl border-border bg-card">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                    Fee Structure
                  </span>
                  <span className="text-sm font-bold text-foreground mt-1 block">
                    {profile.current_academic?.fee_structure_name ||
                      (profile.finance.summary.has_assigned_structure
                        ? 'Assigned'
                        : 'Not Assigned')}
                  </span>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card className="p-5 rounded-2xl border-border bg-card space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Upcoming / Open Dues ({profile.finance.upcoming_dues.length})
                  </h2>
                  {profile.finance.upcoming_dues.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No pending dues.</p>
                  ) : (
                    <div className="space-y-2">
                      {profile.finance.upcoming_dues.map((d) => (
                        <div
                          key={d.student_charge_due_id}
                          className="flex items-center justify-between rounded-xl border border-border/60 p-3 text-xs"
                        >
                          <div>
                            <div className="font-semibold">{d.component_name}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {d.term_name || 'Term'} · Due {formatDisplayDate(d.due_date)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold">{formatCurrency(d.amount_due)}</div>
                            <Badge variant="outline" className="text-[10px] uppercase mt-0.5">
                              {d.status}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-5 rounded-2xl border-border bg-card space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Recent Transactions ({profile.finance.recent_transactions.length})
                  </h2>
                  {profile.finance.recent_transactions.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No transactions recorded.</p>
                  ) : (
                    <div className="space-y-2">
                      {profile.finance.recent_transactions.map((t) => (
                        <div
                          key={t.payment_transaction_id}
                          className="flex items-center justify-between rounded-xl border border-border/60 p-3 text-xs"
                        >
                          <div>
                            <div className="font-semibold uppercase">
                              {t.payment_method} · {t.status}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {formatDisplayDate(t.paid_at)}
                              {t.receipt_number ? ` · Ref: ${t.receipt_number}` : ''}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold">{formatCurrency(t.amount)}</div>
                            {t.receipt_available && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 font-medium">
                                <FileCheck2 className="w-3 h-3" /> Receipt Available
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default StudentDetailsPage;
