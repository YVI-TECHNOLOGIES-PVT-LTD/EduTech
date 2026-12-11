import { z } from 'zod';
import { gender_type, enrollment_status } from '../../constants/student.constants';

const optionalTrimmedString = (maxLen: number, label: string) =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} must not exceed ${maxLen} characters`)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));

const optionalPastDateString = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v))
    .refine(
      (v) => {
        if (!v) return true;
        const d = new Date(v);
        return !Number.isNaN(d.getTime()) && d <= new Date() && d >= new Date('1900-01-01');
      },
      { message: `${label} must be a valid date in the past` },
    );

export const createStudentSchema = z.object({
  org_id: z.string().uuid('Invalid organization ID'),
  application_id: z.string().uuid('Invalid application ID'),
  user_id: z.string().uuid().optional().nullable(),
  admission_no: z.string().trim().max(30).optional(),
  first_name: z
    .string({ required_error: 'First name is required' })
    .trim()
    .min(1, 'First name is required')
    .max(100, 'First name must not exceed 100 characters'),
  last_name: optionalTrimmedString(100, 'Last name'),
  dob: optionalPastDateString('Date of birth'),
  gender: z
    .nativeEnum(gender_type as any)
    .optional()
    .nullable(),
  nationality: optionalTrimmedString(100, 'Nationality'),
  admission_date: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v))
    .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), {
      message: 'Admission date must be a valid date',
    }),
  status: z
    .nativeEnum(enrollment_status as any)
    .optional()
    .default(enrollment_status.active as any),
});

export type CreateStudentDto = z.infer<typeof createStudentSchema>;
