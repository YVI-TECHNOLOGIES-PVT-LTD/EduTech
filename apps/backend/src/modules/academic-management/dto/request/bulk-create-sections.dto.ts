import { z } from 'zod';

export const bulkCreateSectionsSchema = z.object({
  academic_year_grade_id: z.string().uuid('Invalid academic year grade ID'),
  count: z.coerce
    .number({ required_error: 'Number of sections is required' })
    .int('Number of sections must be a whole number')
    .min(1, 'Must create at least 1 section')
    .max(50, 'Cannot create more than 50 sections in a single batch'),
  section_names: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Section name cannot be empty')
        .max(10, 'Section name must not exceed 10 characters'),
    )
    .optional(),
  capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1').optional().nullable(),
  is_active: z.boolean().optional().default(true),
});

export type BulkCreateSectionsDto = z.input<typeof bulkCreateSectionsSchema>;
