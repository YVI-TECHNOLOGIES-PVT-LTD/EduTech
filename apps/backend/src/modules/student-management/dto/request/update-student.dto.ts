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

export const updateStudentSchema = z.object({
  first_name: z
    .string()
    .trim()
    .min(1, 'First name cannot be empty')
    .max(100, 'First name must not exceed 100 characters')
    .optional(),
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
  status: z.nativeEnum(enrollment_status as any).optional(),
  user_id: z.string().uuid().optional().nullable(),
});

export type UpdateStudentDto = z.infer<typeof updateStudentSchema>;
