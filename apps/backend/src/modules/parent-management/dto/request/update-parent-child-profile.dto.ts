import { z } from 'zod';

const optionalTrimmed = (maxLen: number, label: string) =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} must not exceed ${maxLen} characters`)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));

export const updateParentChildProfileSchema = z
  .object({
    first_name: z
      .string()
      .trim()
      .min(1, 'First name is required')
      .max(100, 'First name must not exceed 100 characters')
      .optional(),
    last_name: optionalTrimmed(100, 'Last name'),
    dob: z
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
        { message: 'Date of birth must be a valid date in the past' },
      ),
    gender: z.enum(['male', 'female', 'other']).optional().nullable(),
    nationality: optionalTrimmed(100, 'Nationality'),
    parent_email: z
      .string()
      .trim()
      .max(200, 'Email must not exceed 200 characters')
      .optional()
      .nullable()
      .transform((v) => (v === '' ? null : v))
      .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
        message: 'Guardian email must be a valid email address',
      }),
    parent_phone: z
      .string()
      .trim()
      .max(20, 'Phone must not exceed 20 characters')
      .optional()
      .nullable()
      .transform((v) => (v === '' ? null : v))
      .refine((v) => !v || /^[+\d\s\-()]{7,20}$/.test(v), {
        message: 'Guardian phone must be 7 to 20 valid phone characters',
      }),
    parent_occupation: optionalTrimmed(100, 'Occupation'),
    previous_school_name: optionalTrimmed(200, 'Previous school name'),
    previous_school_board: optionalTrimmed(100, 'Previous school board'),
    previous_grade: optionalTrimmed(50, 'Previous grade'),
    previous_school_year: optionalTrimmed(20, 'Previous school year'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasSecondaryPrevSchool = Boolean(
      data.previous_school_board || data.previous_grade || data.previous_school_year,
    );
    if (hasSecondaryPrevSchool && !data.previous_school_name) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['previous_school_name'],
        message:
          'Previous school name is required when previous board, grade, or academic year is entered',
      });
    }
  });

export type UpdateParentChildProfileDto = z.infer<typeof updateParentChildProfileSchema>;
