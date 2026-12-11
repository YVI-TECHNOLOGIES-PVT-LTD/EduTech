import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  HeartPulse,
  Home,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
  User,
  Users,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { admissionApi } from '../admission.api';
import { toast } from 'sonner';
import { useDispatch } from 'react-redux';
import { apiSlice } from '@/app/store/apiSlice';

interface ParentOnboardingFormCardProps {
  applicationId: string;
  onEnrollmentCompleted?: () => void;
}

const STEPS = [
  { id: 0, label: 'Student', icon: User },
  { id: 1, label: 'Parent', icon: Users },
  { id: 2, label: 'Academics & Address', icon: Home },
  { id: 3, label: 'Documents', icon: FileText },
  { id: 4, label: 'Consents & Submit', icon: ClipboardCheck },
];

export const ParentOnboardingFormCard: React.FC<ParentOnboardingFormCardProps> = ({
  applicationId,
  onEnrollmentCompleted,
}) => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingTypeId, setUploadingTypeId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [onboardingData, setOnboardingData] = useState<any>(null);
  const [formData, setFormData] = useState<any>({
    student: {},
    parent: {},
    academic_history: {},
    address: {},
    emergency_contact: {},
  });
  const [consentChoices, setConsentChoices] = useState<
    Record<string, 'agree' | 'do_not_agree' | 'unanswered'>
  >({});

  const loadOnboarding = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res: any = await admissionApi.getOnboardingForm(applicationId);
      const data = res?.data || res;
      setOnboardingData(data);
      if (data?.form_data) {
        setFormData(data.form_data);
      }
      if (Array.isArray(data?.consents)) {
        const map: Record<string, 'agree' | 'do_not_agree' | 'unanswered'> = {};
        for (const c of data.consents) {
          map[c.consent_key] = c.choice || 'unanswered';
        }
        setConsentChoices(map);
      }
      if (data?.onboarding_status === 'in_progress') {
        setIsFormOpen(true);
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'Unable to load onboarding form');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (applicationId) {
      loadOnboarding();
    }
  }, [applicationId]);

  const buildPayload = () => ({
    ...formData,
    consents: Object.entries(consentChoices).map(([consent_key, choice]) => ({
      consent_key,
      choice,
    })),
  });

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      const res: any = await admissionApi.saveOnboardingDraft(applicationId, buildPayload());
      const data = res?.data || res;
      setOnboardingData(data);
      toast.success('Onboarding draft saved');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  const handleDocumentUpload = async (documentTypeId: string, file: File) => {
    setUploadingTypeId(documentTypeId);
    try {
      await admissionApi.uploadCrmDocument(applicationId, documentTypeId, file);
      toast.success('Document uploaded (pending staff verification)');
      await loadOnboarding();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Document upload failed');
    } finally {
      setUploadingTypeId(null);
    }
  };

  const handleSubmitOnboarding = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res: any = await admissionApi.submitOnboarding(applicationId, buildPayload());
      const data = res?.data || res;
      dispatch(
        apiSlice.util.invalidateTags([
          'ParentPortal',
          'Application',
          'Student',
          'Parent',
          'Enrollment',
        ]),
      );
      toast.success(
        data?.onboarding_status === 'completed'
          ? `Congratulations! Student Enrolment Completed (${data?.student?.admission_no || 'Active'})`
          : 'Onboarding & Consent submitted successfully! Awaiting document verification & final Admin enrolment.',
      );
      await loadOnboarding();
      if (onEnrollmentCompleted) onEnrollmentCompleted();
    } catch (err: any) {
      const isTimeout =
        err?.code === 'ECONNABORTED' ||
        err?.isTimeout ||
        (typeof err?.message === 'string' && err.message.toLowerCase().includes('timeout'));
      if (isTimeout) {
        try {
          const checkRes: any = await admissionApi.getOnboardingForm(applicationId);
          const checkData = checkRes?.data || checkRes;
          if (checkData?.onboarding_status === 'completed') {
            setOnboardingData(checkData);
            dispatch(
              apiSlice.util.invalidateTags([
                'ParentPortal',
                'Application',
                'Student',
                'Parent',
                'Enrollment',
              ]),
            );
            toast.success(
              `Congratulations! Student Successfully Registered (${checkData?.admission_no || 'Active'}).`,
            );
            if (onEnrollmentCompleted) onEnrollmentCompleted();
            return;
          }
        } catch {
          // Fall through to recoverable error message
        }
      }
      const msg =
        err?.friendlyMessage ||
        err?.response?.data?.error ||
        err?.message ||
        'Onboarding submission failed. Please retry or refresh to verify status.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Card className="p-6 border border-indigo-200 dark:border-indigo-800">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>Loading student registration &amp; onboarding form...</span>
        </div>
      </Card>
    );
  }

  if (!onboardingData) {
    return errorMsg ? (
      <Card className="p-5 border border-rose-200 bg-rose-50/40 text-xs text-rose-700 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{errorMsg}</span>
      </Card>
    ) : null;
  }

  // Submitted Onboarding View (awaiting Admin document verification & final Confirm Enrolment)
  if (onboardingData.onboarding_status === 'submitted') {
    return (
      <Card className="p-6 border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300">
            <ClipboardCheck className="w-5 h-5" />
            <h3 className="text-sm font-black">Onboarding Submitted Successfully</h3>
          </div>
          <Badge className="bg-indigo-600 text-white text-[10px] uppercase">
            Awaiting Final Admin Enrolment
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          Your student details, uploaded documents, and consent responses have been saved against
          provisional enrollment{' '}
          <strong className="font-mono">{onboardingData.enrollment_id?.slice(0, 8)}</strong>. Once
          staff verifies your mandatory documents and Admin confirms enrolment, your permanent
          Admission Number will be issued.
        </p>
      </Card>
    );
  }

  // Completed Enrollment View
  if (onboardingData.onboarding_status === 'completed' && onboardingData.enrollment) {
    const enr = onboardingData.enrollment;
    return (
      <Card className="p-6 border border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
            <GraduationCap className="w-5 h-5" />
            <h3 className="text-sm font-black">
              Congratulations! Student Successfully Registered.
            </h3>
          </div>
          <Badge className="bg-emerald-600 text-white text-[10px] uppercase">ENROLLED</Badge>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
            <span className="block text-[10px] text-muted-foreground">Student Name</span>
            <span className="font-bold">
              {formData.student?.first_name} {formData.student?.last_name}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
            <span className="block text-[10px] text-muted-foreground">Admission No</span>
            <span className="font-mono font-bold">{onboardingData.admission_no}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
            <span className="block text-[10px] text-muted-foreground">Academic Year</span>
            <span className="font-bold">{onboardingData.academic_year_name || 'Current'}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
            <span className="block text-[10px] text-muted-foreground">Grade</span>
            <span className="font-bold">{onboardingData.grade_name || '—'}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
            <span className="block text-[10px] text-muted-foreground">Section</span>
            <span className="font-bold">{enr.section_name || 'Pending Assignment'}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-white dark:bg-background border">
            <span className="block text-[10px] text-muted-foreground">Enrollment Date</span>
            <span className="font-bold">
              {enr.enrollment_date ? new Date(enr.enrollment_date).toLocaleDateString() : 'Today'}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            onClick={() => navigate('/app/parent/children')}
            className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Users className="w-3.5 h-3.5 mr-1.5" />
            Go to My Children
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate('/app/parent/dashboard')}
            className="text-xs font-bold"
          >
            Open Parent Dashboard
          </Button>
        </div>
      </Card>
    );
  }

  // Payment Verified -> Student Registered -> Onboarding Form Active
  const docs = onboardingData.documents || [];
  const consents = onboardingData.consents || [];

  return (
    <Card className="p-6 border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-card space-y-5">
      {/* Banner */}
      <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-black text-xs">
            <ShieldCheck className="w-4 h-4" />
            <span>Your First-Quarter Payment Is Verified!</span>
          </div>
          <p className="text-xs text-emerald-700 dark:text-emerald-300">
            Student record created (Admission No:{' '}
            <strong className="font-mono">{onboardingData.admission_no}</strong>). Complete the
            student onboarding form below to finalize enrollment in{' '}
            <strong>{onboardingData.grade_name || 'your grade'}</strong>.
          </p>
        </div>
        {!isFormOpen && (
          <Button
            size="sm"
            onClick={() => setIsFormOpen(true)}
            className="text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            Complete Onboarding
          </Button>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isFormOpen && (
        <div className="space-y-5">
          {/* Stepper */}
          <div className="flex flex-wrap gap-2 border-b pb-3">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>
                    {s.id + 1}. {s.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Step 1: Student Info */}
          {step === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">First Name *</label>
                <input
                  value={formData.student?.first_name || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      student: { ...formData.student, first_name: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Last Name (Optional)</label>
                <input
                  value={formData.student?.last_name || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      student: { ...formData.student, last_name: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Date of Birth *</label>
                <input
                  type="date"
                  value={formData.student?.dob || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      student: { ...formData.student, dob: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Gender *</label>
                <select
                  value={formData.student?.gender || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      student: { ...formData.student, gender: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                >
                  <option value="">Select gender...</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Nationality (Optional)</label>
                <input
                  value={formData.student?.nationality || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      student: { ...formData.student, nationality: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
            </div>
          )}

          {/* Step 2: Parent / Guardian */}
          {step === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Parent / Guardian First Name *</label>
                <input
                  value={formData.parent?.first_name || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      parent: { ...formData.parent, first_name: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Last Name (Optional)</label>
                <input
                  value={formData.parent?.last_name || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      parent: { ...formData.parent, last_name: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Relationship *</label>
                <select
                  value={formData.parent?.relationship || 'guardian'}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      parent: { ...formData.parent, relationship: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                >
                  <option value="father">Father</option>
                  <option value="mother">Mother</option>
                  <option value="guardian">Guardian</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Phone Number *</label>
                <input
                  value={formData.parent?.phone || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      parent: { ...formData.parent, phone: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Email (Optional)</label>
                <input
                  type="email"
                  value={formData.parent?.email || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      parent: { ...formData.parent, email: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Occupation (Optional)</label>
                <input
                  value={formData.parent?.occupation || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      parent: { ...formData.parent, occupation: e.target.value },
                    })
                  }
                  className="w-full border rounded-lg px-3 py-2 bg-background"
                />
              </div>
            </div>
          )}

          {/* Step 3: Academic History, Address & Emergency Contact */}
          {step === 2 && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Previous School Name (Optional)</label>
                  <input
                    value={formData.academic_history?.previous_school_name || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        academic_history: {
                          ...formData.academic_history,
                          previous_school_name: e.target.value,
                        },
                      })
                    }
                    className="w-full border rounded-lg px-3 py-2 bg-background"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Previous Board (Optional)</label>
                  <input
                    value={formData.academic_history?.previous_school_board || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        academic_history: {
                          ...formData.academic_history,
                          previous_school_board: e.target.value,
                        },
                      })
                    }
                    className="w-full border rounded-lg px-3 py-2 bg-background"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Residential Address (Optional)</label>
                  <input
                    value={formData.address?.residential_line1 || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, residential_line1: e.target.value },
                      })
                    }
                    className="w-full border rounded-lg px-3 py-2 bg-background"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">City &amp; Postal Code (Optional)</label>
                  <div className="flex gap-2">
                    <input
                      placeholder="City"
                      value={formData.address?.residential_city || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          address: { ...formData.address, residential_city: e.target.value },
                        })
                      }
                      className="w-full border rounded-lg px-3 py-2 bg-background"
                    />
                    <input
                      placeholder="PIN / ZIP"
                      value={formData.address?.residential_postal_code || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          address: {
                            ...formData.address,
                            residential_postal_code: e.target.value,
                          },
                        })
                      }
                      className="w-32 border rounded-lg px-3 py-2 bg-background"
                    />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-xl border bg-muted/20 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                  Emergency Contact (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    placeholder="Contact Name"
                    value={formData.emergency_contact?.contact_name || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        emergency_contact: {
                          ...formData.emergency_contact,
                          contact_name: e.target.value,
                        },
                      })
                    }
                    className="border rounded-lg px-3 py-2 bg-background"
                  />
                  <input
                    placeholder="Relationship"
                    value={formData.emergency_contact?.relationship || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        emergency_contact: {
                          ...formData.emergency_contact,
                          relationship: e.target.value,
                        },
                      })
                    }
                    className="border rounded-lg px-3 py-2 bg-background"
                  />
                  <input
                    placeholder="Emergency Phone"
                    value={formData.emergency_contact?.phone || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        emergency_contact: {
                          ...formData.emergency_contact,
                          phone: e.target.value,
                        },
                      })
                    }
                    className="border rounded-lg px-3 py-2 bg-background"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Documents */}
          {step === 3 && (
            <div className="space-y-2.5 text-xs">
              {docs.length === 0 ? (
                <p className="text-muted-foreground">No active document types configured.</p>
              ) : (
                docs.map((doc: any) => (
                  <div
                    key={doc.document_type_id}
                    className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{doc.document_name}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {doc.is_mandatory ? 'Mandatory' : 'Optional'}
                        </Badge>
                        <Badge
                          className={
                            doc.verify_status === 'verified'
                              ? 'bg-emerald-600 text-white text-[10px]'
                              : doc.verify_status === 'rejected'
                                ? 'bg-rose-600 text-white text-[10px]'
                                : doc.uploaded
                                  ? 'bg-amber-600 text-white text-[10px]'
                                  : 'bg-muted text-muted-foreground text-[10px]'
                          }
                        >
                          {doc.verify_status === 'not_uploaded'
                            ? 'Not Uploaded'
                            : doc.verify_status === 'pending'
                              ? 'Pending Verification'
                              : doc.verify_status}
                        </Badge>
                      </div>
                      {doc.original_file_name && (
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          File: {doc.original_file_name}
                        </p>
                      )}
                      {doc.verification_remarks && (
                        <p className="text-[11px] text-rose-600 mt-0.5">
                          Remarks: {doc.verification_remarks}
                        </p>
                      )}
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-background hover:bg-muted cursor-pointer font-bold">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingTypeId === doc.document_type_id
                          ? 'Uploading...'
                          : doc.uploaded
                            ? 'Replace'
                            : 'Upload'}
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        disabled={uploadingTypeId === doc.document_type_id}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleDocumentUpload(doc.document_type_id, file);
                        }}
                      />
                    </label>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Step 5: Consents & Submit */}
          {step === 4 && (
            <div className="space-y-3 text-xs">
              {consents.map((c: any) => {
                const choice = consentChoices[c.consent_key] || 'unanswered';
                return (
                  <div key={c.consent_key} className="p-3.5 rounded-xl border space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">{c.title}</span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          v{c.version}
                        </Badge>
                        <Badge
                          variant={c.is_mandatory ? 'default' : 'outline'}
                          className="text-[10px]"
                        >
                          {c.is_mandatory ? 'Mandatory' : 'Optional'}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">{c.content}</p>
                    <div className="flex items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input
                          type="radio"
                          name={`consent-${c.consent_key}`}
                          checked={choice === 'agree'}
                          onChange={() =>
                            setConsentChoices({ ...consentChoices, [c.consent_key]: 'agree' })
                          }
                        />
                        <span>Agree</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input
                          type="radio"
                          name={`consent-${c.consent_key}`}
                          checked={choice === 'do_not_agree'}
                          onChange={() =>
                            setConsentChoices({
                              ...consentChoices,
                              [c.consent_key]: 'do_not_agree',
                            })
                          }
                        />
                        <span>Do Not Agree</span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={handleSaveDraft}
                className="text-xs"
              >
                <Save className="w-3.5 h-3.5 mr-1" /> {saving ? 'Saving...' : 'Save Draft'}
              </Button>
            </div>
            <div className="flex items-center gap-2">
              {step < STEPS.length - 1 ? (
                <Button
                  size="sm"
                  onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                  className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  Next <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={submitting}
                  onClick={handleSubmitOnboarding}
                  className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                  {submitting ? 'Submitting Onboarding...' : 'Submit Onboarding & Consent'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
};
