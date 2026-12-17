import prisma from '../../../lib/prismaClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

export interface RollNumberRepairItem {
  enrollment_id: string;
  student_id: string;
  admission_no: string | null;
  student_name: string;
  academic_year_id: string;
  academic_year_name: string;
  grade_name: string;
  section_id: string;
  section_name: string;
  enrollment_date: string;
  assigned_roll_number: string;
}

export interface RollNumberRepairReport {
  org_id: string;
  dry_run: boolean;
  eligible_missing_count: number;
  repaired_count: number;
  skipped_provisional_count: number;
  skipped_unsectioned_count: number;
  items: RollNumberRepairItem[];
}

/**
 * Computes the next sequential Roll Number for a section given existing roll numbers.
 * Formats numbers as 'R-01', 'R-02', ..., 'R-10', 'R-100'.
 */
export function computeNextSequentialRollNumber(
  existingRollNumbers: Array<string | null | undefined>,
): string {
  let maxNum = 0;
  const used = new Set<string>();

  for (const raw of existingRollNumbers) {
    if (!raw) continue;
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    used.add(trimmed);
    const digits = trimmed.replace(/[^0-9]/g, '');
    if (digits) {
      const parsed = Number.parseInt(digits, 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  let nextNum = maxNum + 1;
  let padded = String(nextNum).padStart(2, '0');
  let candidate = `R-${padded}`;
  while (used.has(candidate) || used.has(padded) || used.has(String(nextNum))) {
    nextNum += 1;
    padded = String(nextNum).padStart(2, '0');
    candidate = `R-${padded}`;
  }
  return candidate;
}

export class RollNumberService {
  /**
   * Atomically allocates the next sequential Roll Number for a given section inside
   * an active Prisma transaction (`tx`). Uses `SELECT ... FOR UPDATE` on `sections`
   * to serialize concurrent enrollments in the same section.
   */
  static async allocateNextRollNumberInTx(tx: any, sectionId: string): Promise<string> {
    if (!sectionId) {
      throw new Error('sectionId is required to allocate a Roll Number');
    }

    if (isValidUuid(sectionId) && typeof tx.$queryRawUnsafe === 'function') {
      await tx.$queryRawUnsafe(
        `SELECT section_id FROM public.sections WHERE section_id = $1::uuid FOR UPDATE`,
        sectionId,
      );
    }

    let existingRolls: Array<string | null> = [];
    if (typeof tx.student_enrollments?.findMany === 'function') {
      const rows = await tx.student_enrollments.findMany({
        where: {
          section_id: sectionId,
          roll_number: { not: null },
        },
        select: { roll_number: true },
      });
      existingRolls = (rows || []).map((r: any) => r.roll_number);
    } else if (typeof tx.$queryRawUnsafe === 'function') {
      const rows: any[] = await tx.$queryRawUnsafe(
        `SELECT roll_number FROM public.student_enrollments WHERE section_id = $1::uuid AND roll_number IS NOT NULL`,
        sectionId,
      );
      existingRolls = (rows || []).map((r: any) => r.roll_number);
    }

    return computeNextSequentialRollNumber(existingRolls);
  }

  /**
   * Ensures an officially confirmed active enrollment has a Roll Number if it has a section
   * and currently has `roll_number === null`. Preserves any existing Roll Number.
   */
  static async resolveMissingRollNumberForConfirmationInTx(
    tx: any,
    enrollmentId: string,
    fallbackSectionId?: string | null,
  ): Promise<string | undefined> {
    if (typeof tx.student_enrollments?.findUnique !== 'function') {
      return fallbackSectionId ? this.allocateNextRollNumberInTx(tx, fallbackSectionId) : undefined;
    }

    const current = await tx.student_enrollments.findUnique({
      where: { enrollment_id: enrollmentId },
      select: { enrollment_id: true, section_id: true, roll_number: true },
    });

    if (!current) return undefined;
    if (current.roll_number && String(current.roll_number).trim() !== '') {
      return current.roll_number;
    }

    const targetSectionId = current.section_id || fallbackSectionId || null;
    if (!targetSectionId) return undefined;

    return this.allocateNextRollNumberInTx(tx, targetSectionId);
  }

  /**
   * Audits and optionally repairs active, officially enrolled students whose `roll_number` is NULL.
   * Respects actual `enrollment_date` / `created_at` timeline, skips provisional enrollments,
   * and never modifies existing Roll Numbers or permanent Admission Numbers.
   */
  static async repairMissingRollNumbers(
    orgId: string,
    options: {
      dryRun?: boolean;
      academicYearId?: string;
      sectionId?: string;
      actorUserId?: string | null;
    } = {},
  ): Promise<RollNumberRepairReport> {
    if (!isValidUuid(orgId)) {
      throw new Error('Valid organization UUID is required for Roll Number repair');
    }

    const dryRun = Boolean(options.dryRun);
    const ayFilter = isValidUuid(options.academicYearId) ? options.academicYearId : null;
    const secFilter = isValidUuid(options.sectionId) ? options.sectionId : null;

    const [eligibleRows, skippedStats] = await Promise.all([
      prisma.$queryRawUnsafe<any[]>(
        `
        SELECT
          se.enrollment_id,
          se.student_id,
          se.section_id,
          se.enrollment_date::text AS enrollment_date,
          se.created_at::text AS created_at,
          s.admission_no,
          TRIM(CONCAT(COALESCE(s.first_name, ''), ' ', COALESCE(s.last_name, ''))) AS student_name,
          ay.academic_year_id,
          ay.academic_year_name,
          g.grade_name,
          sec.section_name
        FROM public.student_enrollments se
        JOIN public.students s ON s.student_id = se.student_id
        JOIN public.academic_year_grades ayg ON ayg.academic_year_grade_id = se.academic_year_grade_id
        JOIN public.academic_years ay ON ay.academic_year_id = ayg.academic_year_id
        JOIN public.grades g ON g.grade_id = ayg.grade_id
        JOIN public.sections sec ON sec.section_id = se.section_id
        WHERE s.org_id = $1::uuid
          AND ay.org_id = $1::uuid
          AND se.status = 'active'
          AND se.section_id IS NOT NULL
          AND se.roll_number IS NULL
          AND s.admission_no IS NOT NULL
          AND s.admission_no NOT LIKE 'PROV-%'
          AND (se.remarks IS NULL OR se.remarks NOT LIKE '%[CONFIRMATION_STATUS:provisional]%')
          AND ($2::uuid IS NULL OR ay.academic_year_id = $2::uuid)
          AND ($3::uuid IS NULL OR se.section_id = $3::uuid)
        ORDER BY se.section_id ASC, se.enrollment_date ASC, se.created_at ASC, se.enrollment_id ASC
        `,
        orgId,
        ayFilter,
        secFilter,
      ),
      prisma.$queryRawUnsafe<any[]>(
        `
        SELECT
          COUNT(*) FILTER (
            WHERE se.roll_number IS NULL
              AND (s.admission_no IS NULL OR s.admission_no LIKE 'PROV-%' OR se.remarks LIKE '%[CONFIRMATION_STATUS:provisional]%')
          )::int AS skipped_provisional_count,
          COUNT(*) FILTER (
            WHERE se.roll_number IS NULL
              AND se.section_id IS NULL
              AND s.admission_no IS NOT NULL
              AND s.admission_no NOT LIKE 'PROV-%'
              AND (se.remarks IS NULL OR se.remarks NOT LIKE '%[CONFIRMATION_STATUS:provisional]%')
          )::int AS skipped_unsectioned_count
        FROM public.student_enrollments se
        JOIN public.students s ON s.student_id = se.student_id
        JOIN public.academic_year_grades ayg ON ayg.academic_year_grade_id = se.academic_year_grade_id
        WHERE s.org_id = $1::uuid
          AND se.status = 'active'
          AND ($2::uuid IS NULL OR ayg.academic_year_id = $2::uuid)
        `,
        orgId,
        ayFilter,
      ),
    ]);

    const skippedProvisional = Number(skippedStats[0]?.skipped_provisional_count || 0);
    const skippedUnsectioned = Number(skippedStats[0]?.skipped_unsectioned_count || 0);

    if (eligibleRows.length === 0) {
      return {
        org_id: orgId,
        dry_run: dryRun,
        eligible_missing_count: 0,
        repaired_count: 0,
        skipped_provisional_count: skippedProvisional,
        skipped_unsectioned_count: skippedUnsectioned,
        items: [],
      };
    }

    // Group by section_id while preserving timeline order within each section
    const bySection = new Map<string, any[]>();
    for (const row of eligibleRows) {
      const list = bySection.get(row.section_id) || [];
      list.push(row);
      bySection.set(row.section_id, list);
    }

    const items: RollNumberRepairItem[] = [];
    let repairedCount = 0;

    if (dryRun) {
      for (const [sectionId, rows] of bySection.entries()) {
        const existingRows = await prisma.student_enrollments.findMany({
          where: { section_id: sectionId, roll_number: { not: null } },
          select: { roll_number: true },
        });
        const runningRolls = existingRows.map((r) => r.roll_number);
        for (const row of rows) {
          const nextRoll = computeNextSequentialRollNumber(runningRolls);
          runningRolls.push(nextRoll);
          items.push({
            enrollment_id: row.enrollment_id,
            student_id: row.student_id,
            admission_no: row.admission_no,
            student_name: row.student_name || row.admission_no || 'Student',
            academic_year_id: row.academic_year_id,
            academic_year_name: row.academic_year_name,
            grade_name: row.grade_name,
            section_id: row.section_id,
            section_name: row.section_name,
            enrollment_date: row.enrollment_date,
            assigned_roll_number: nextRoll,
          });
        }
      }
    } else {
      const actorUuid = isValidUuid(options.actorUserId) ? options.actorUserId : null;
      await prisma.$transaction(
        async (tx) => {
          for (const [sectionId, rows] of bySection.entries()) {
            await tx.$queryRawUnsafe(
              `SELECT section_id FROM public.sections WHERE section_id = $1::uuid FOR UPDATE`,
              sectionId,
            );
            const existingRows = await tx.student_enrollments.findMany({
              where: { section_id: sectionId, roll_number: { not: null } },
              select: { roll_number: true },
            });
            const runningRolls: Array<string | null> = existingRows.map((r) => r.roll_number);

            for (const row of rows) {
              const nextRoll = computeNextSequentialRollNumber(runningRolls);
              runningRolls.push(nextRoll);
              await tx.student_enrollments.update({
                where: { enrollment_id: row.enrollment_id },
                data: {
                  roll_number: nextRoll,
                  updated_at: new Date(),
                  ...(actorUuid ? { updated_by: actorUuid } : {}),
                },
              });
              repairedCount += 1;
              items.push({
                enrollment_id: row.enrollment_id,
                student_id: row.student_id,
                admission_no: row.admission_no,
                student_name: row.student_name || row.admission_no || 'Student',
                academic_year_id: row.academic_year_id,
                academic_year_name: row.academic_year_name,
                grade_name: row.grade_name,
                section_id: row.section_id,
                section_name: row.section_name,
                enrollment_date: row.enrollment_date,
                assigned_roll_number: nextRoll,
              });
            }
          }
        },
        { maxWait: 15000, timeout: 30000 },
      );
    }

    return {
      org_id: orgId,
      dry_run: dryRun,
      eligible_missing_count: items.length,
      repaired_count: repairedCount,
      skipped_provisional_count: skippedProvisional,
      skipped_unsectioned_count: skippedUnsectioned,
      items,
    };
  }
}
