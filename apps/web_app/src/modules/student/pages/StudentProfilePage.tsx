import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useStudents } from '../hooks/useStudents';
import { useStudent } from '../hooks/useStudent';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { Input } from '../../../components/ui/input';
import { Badge } from '../../../components/ui/badge';
import { Save, ArrowLeft, AlertTriangle, CheckCircle2 } from 'lucide-react';

export function StudentProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { student, isLoadingStudent } = useStudent(id || '');
  const { updateProfile } = useStudents();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('');
  const [nationality, setNationality] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!student) return;
    const s = student as any;
    setFirstName(s.first_name || '');
    setLastName(s.last_name || '');
    setDob(s.dob ? String(s.dob).slice(0, 10) : '');
    setGender(s.gender || '');
    setNationality(s.nationality || '');
  }, [student]);

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (!firstName.trim()) {
      errors.first_name = 'First name is required.';
    } else if (firstName.trim().length > 100) {
      errors.first_name = 'First name must not exceed 100 characters.';
    }
    if (lastName.trim().length > 100) {
      errors.last_name = 'Last name must not exceed 100 characters.';
    }
    if (dob) {
      const parsed = new Date(dob);
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed > new Date() ||
        parsed < new Date('1900-01-01')
      ) {
        errors.dob = 'Date of birth must be a valid date in the past.';
      }
    }
    if (nationality.trim().length > 100) {
      errors.nationality = 'Nationality must not exceed 100 characters.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);
    if (!validate()) return;

    setSaving(true);
    try {
      await updateProfile({
        id: id!,
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim() || null,
          dob: dob || null,
          gender: gender || null,
          nationality: nationality.trim() || null,
        },
      });
      setSubmitSuccess('Student profile updated successfully.');
      navigate(`/app/students/${id}`);
    } catch (err: any) {
      setSubmitError(err?.data?.error || err?.message || 'Failed to update student profile.');
    } finally {
      setSaving(false);
    }
  };

  if (isLoadingStudent && !student) {
    return <div className="p-6 text-sm text-muted-foreground">Loading student profile...</div>;
  }

  return (
    <form onSubmit={handleSave} noValidate className="space-y-6 pb-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="p-2 hover:bg-muted rounded-xl"
          aria-label="Go back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-2xl font-black text-foreground">Edit Student Profile</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Fields marked <span className="text-red-600 font-bold">*</span> are mandatory. Optional
            fields may be left blank.
          </p>
        </div>
      </div>

      {submitError && (
        <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}
      {submitSuccess && (
        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{submitSuccess}</span>
        </div>
      )}

      <Card className="p-6 border border-border shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <h3 className="text-xs font-black text-muted-foreground uppercase tracking-wide">
            Student Identity & Optional Details
          </h3>
          {(student as any)?.admission_no && (
            <Badge variant="outline" className="text-[11px]">
              Admission No (Read-Only): {(student as any).admission_no}
            </Badge>
          )}
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="sp-first-name" className="block text-xs font-semibold">
              First Name <span className="text-red-600">*</span>
            </label>
            <Input
              id="sp-first-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.first_name)}
            />
            {fieldErrors.first_name && (
              <p className="text-[11px] text-red-600">{fieldErrors.first_name}</p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="sp-last-name" className="block text-xs font-semibold">
              Last Name <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <Input
              id="sp-last-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.last_name)}
            />
            {fieldErrors.last_name && (
              <p className="text-[11px] text-red-600">{fieldErrors.last_name}</p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="sp-dob" className="block text-xs font-semibold">
              Date of Birth <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <Input
              id="sp-dob"
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              aria-invalid={Boolean(fieldErrors.dob)}
            />
            {fieldErrors.dob && <p className="text-[11px] text-red-600">{fieldErrors.dob}</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="sp-gender" className="block text-xs font-semibold">
              Gender <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <select
              id="sp-gender"
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="w-full h-9 px-3 bg-background border border-input rounded-lg text-sm"
            >
              <option value="">Not specified</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="sp-nationality" className="block text-xs font-semibold">
              Nationality <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <Input
              id="sp-nationality"
              placeholder="e.g. Indian"
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              aria-invalid={Boolean(fieldErrors.nationality)}
            />
            {fieldErrors.nationality && (
              <p className="text-[11px] text-red-600">{fieldErrors.nationality}</p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => navigate(-1)} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} className="flex items-center gap-1.5">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile Details'}
          </Button>
        </div>
      </Card>
    </form>
  );
}

export default StudentProfilePage;
