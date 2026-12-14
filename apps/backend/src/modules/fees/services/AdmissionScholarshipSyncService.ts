import prisma from '../../../lib/prismaClient';
import { logger } from '../../../utils/logger';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toUuid = (v?: string | null): string | null => (v && UUID_REGEX.test(v) ? v : null);

const roundMoney = (val: number): number => Math.round((val + Number.EPSILON) * 100) / 100;

export interface ScholarshipSyncResult {
  synced: boolean;
  already_exists: boolean;
  scholarship_concession_id: string | null;
  student_id: string;
  academic_year_id: string;
  percentage: number;
  discount_applied_amount: number;
  affected_dues_count: number;
  reason?: string;
}

export class AdmissionScholarshipSyncService {
  /**
   * Idempotently syncs an approved admission decision scholarship into Finance `scholarship_concessions`
   * and applies the discount across unpaid dues for the student's academic year without duplicating
   * existing `SCHOLARSHIP_ADJUSTMENT` credits or altering paid receipts.
   */
  public static async syncForStudent(
    orgId: string,
    studentId: string,
    actorUserId?: string | null,
    targetAcademicYearId?: string | null,
  ): Promise<ScholarshipSyncResult> {
    const safeOrgId = toUuid(orgId);
    const safeStudentId = toUuid(studentId);
    if (!safeOrgId || !safeStudentId) {
      throw new Error('Valid organization ID and student ID are required');
    }

    const student = await prisma.students.findFirst({
      where: { student_id: safeStudentId, org_id: safeOrgId },
      include: {
        admissions_applications: {
          include: {
            admission_decisions: true,
          },
        },
        student_enrollments: {
          where: { status: 'active' },
          orderBy: { created_at: 'desc' },
          take: 1,
          include: { academic_year_grades: true },
        },
      },
    });

    if (!student) {
      throw new Error(`Student ${safeStudentId} not found in organization`);
    }

    const app = student.admissions_applications;
    const decision = app?.admission_decisions;
    const academicYearId =
      toUuid(targetAcademicYearId) ||
      student.student_enrollments[0]?.academic_year_grades?.academic_year_id ||
      app?.academic_year_id ||
      null;

    if (!academicYearId) {
      return {
        synced: false,
        already_exists: false,
        scholarship_concession_id: null,
        student_id: safeStudentId,
        academic_year_id: '',
        percentage: 0,
        discount_applied_amount: 0,
        affected_dues_count: 0,
        reason: 'No academic year found for student enrollment',
      };
    }

    const pct = Number(decision?.scholarship_percentage || 0);
    if (!decision || decision.decision_status !== 'approved' || pct <= 0 || pct > 100) {
      return {
        synced: false,
        already_exists: false,
        scholarship_concession_id: null,
        student_id: safeStudentId,
        academic_year_id: academicYearId,
        percentage: 0,
        discount_applied_amount: 0,
        affected_dues_count: 0,
        reason: 'No approved admission scholarship found',
      };
    }

    // Check if an approved/applied admission scholarship concession already exists (idempotency)
    const existingConcession = await prisma.scholarship_concessions.findFirst({
      where: {
        student_id: safeStudentId,
        academic_year_id: academicYearId,
        status: { in: ['approved', 'applied'] },
      },
    });

    if (existingConcession) {
      return {
        synced: false,
        already_exists: true,
        scholarship_concession_id: existingConcession.scholarship_concession_id,
        student_id: safeStudentId,
        academic_year_id: academicYearId,
        percentage: Number(
          existingConcession.applied_percentage ||
            existingConcession.approved_percentage ||
            existingConcession.concession_percentage ||
            pct,
        ),
        discount_applied_amount: 0,
        affected_dues_count: 0,
        reason: 'Scholarship concession already recorded in Finance',
      };
    }

    // Resolve valid actor UUID for FK constraints on scholarship_concessions
    let validActorId =
      toUuid(actorUserId) || toUuid(decision.decided_by) || toUuid(app?.created_by);
    if (!validActorId) {
      const orgUser = await prisma.users.findFirst({
        where: { org_id: safeOrgId, status: 'active' },
        select: { user_id: true },
      });
      validActorId = orgUser?.user_id || null;
    }
    if (!validActorId) {
      throw new Error('Could not resolve an authorized user ID for scholarship concession audit');
    }

    const concessionName = `Admission Merit Scholarship (${app?.application_number || 'ADMISSION'})`;
    const reason = `Approved during Admission Decision (${app?.application_number || safeStudentId}) — ${pct}%`;

    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Create scholarship_concessions record in 'approved' state
        const inserted = await tx.scholarship_concessions.create({
          data: {
            student_id: safeStudentId,
            academic_year_id: academicYearId,
            scholarship_type: 'merit',
            concession_name: concessionName,
            concession_percentage: pct,
            scope: 'academic_year',
            status: 'approved',
            recommendation_reason: reason,
            recommended_by: validActorId!,
            recommended_at: decision.decision_date || new Date(),
            approved_percentage: pct,
            approved_by: toUuid(decision.decided_by) || validActorId!,
            approved_at: decision.decision_date || new Date(),
            created_by: validActorId!,
            updated_by: validActorId!,
          },
        });

        // 2. Find active unpaid/partially-paid dues for this student & academic year
        const dues = await tx.student_charge_dues.findMany({
          where: {
            status: { in: ['pending', 'overdue', 'partially_paid'] },
            amount_due: { gt: 0 },
            student_charges: {
              student_id: safeStudentId,
              status: 'active',
              student_fee_assignments: {
                student_enrollments: {
                  academic_year_grades: {
                    academic_year_id: academicYearId,
                  },
                },
              },
            },
          },
          include: {
            student_charges: {
              select: { student_charge_id: true, amount: true, status: true },
            },
            payment_allocations: {
              include: { payment_transactions: true },
            },
          },
          orderBy: [{ due_date: 'asc' }, { created_at: 'asc' }],
        });

        let totalDiscountApplied = 0;
        let affectedDuesCount = 0;
        const allocPlan: Array<{
          dueId: string;
          amount: number;
          currentDueAmt: number;
          paidAlloc: number;
        }> = [];

        for (const due of dues) {
          // Never double-discount a due that already received a SCHOLARSHIP_ADJUSTMENT allocation
          const hasExistingSchAdj = (due.payment_allocations || []).some(
            (a: any) =>
              a?.payment_transactions?.gateway_name === 'SCHOLARSHIP_ADJUSTMENT' &&
              a?.payment_transactions?.status === 'success',
          );
          if (hasExistingSchAdj) continue;

          // Never reduce a due below already-paid allocations
          const paidAlloc = (due.payment_allocations || []).reduce(
            (s: number, a: any) =>
              a?.payment_transactions?.status === 'success'
                ? s + Number(a.allocated_amount || 0)
                : s,
            0,
          );
          const currentDueAmt = Number(due.amount_due.toString());
          const targetDiscount = roundMoney(currentDueAmt * (pct / 100));
          const maxReducible = Math.max(0, roundMoney(currentDueAmt - paidAlloc));
          const discount = Math.min(targetDiscount, maxReducible);
          if (discount <= 0) continue;

          allocPlan.push({
            dueId: due.student_charge_due_id,
            amount: discount,
            currentDueAmt,
            paidAlloc,
          });
          totalDiscountApplied = roundMoney(totalDiscountApplied + discount);
          affectedDuesCount++;
        }

        // 3. Record scholarship discount as a SCHOLARSHIP_ADJUSTMENT financial adjustment
        // (DB triggers forbid mutating student_charges.amount or student_charge_dues.amount_due after dues exist)
        if (allocPlan.length > 0 && totalDiscountApplied > 0) {
          const adjOrderRef = `SCH-SYNC-${safeStudentId.replace(/-/g, '').slice(0, 12).toUpperCase()}-${academicYearId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
          const existingOrder =
            typeof tx.payment_orders?.findFirst === 'function'
              ? await tx.payment_orders.findFirst({
                  where: { order_reference: adjOrderRef },
                })
              : null;

          if (!existingOrder) {
            const adjOrder = await tx.payment_orders.create({
              data: {
                student_id: safeStudentId,
                student_charge_due_id: allocPlan[0].dueId,
                amount: totalDiscountApplied,
                currency_code: 'INR',
                status: 'paid',
                order_reference: adjOrderRef,
                description: `Approved Admission Scholarship / Concession Credit (${app?.application_number || safeStudentId})`,
                created_by: validActorId!,
                updated_by: validActorId!,
              },
            });

            const adjTx = await tx.payment_transactions.create({
              data: {
                payment_order_id: adjOrder.payment_order_id,
                payment_method: 'other',
                status: 'success',
                gateway_name: 'SCHOLARSHIP_ADJUSTMENT',
                gateway_order_id: adjOrderRef,
                gateway_transaction_id: adjOrderRef,
                amount: totalDiscountApplied,
                currency_code: 'INR',
                transaction_date: new Date(),
                gateway_response: {
                  type: 'scholarship_concession_credit',
                  scholarship_concession_id: inserted.scholarship_concession_id,
                  scholarship_percentage: pct,
                },
                created_by: validActorId!,
                updated_by: validActorId!,
              },
            });

            for (const item of allocPlan) {
              await tx.payment_allocations.create({
                data: {
                  payment_transaction_id: adjTx.payment_transaction_id,
                  student_charge_due_id: item.dueId,
                  allocated_amount: item.amount,
                  created_by: validActorId!,
                  updated_by: validActorId!,
                },
              });

              if (typeof tx.student_charge_dues?.update === 'function') {
                const newAllocated = roundMoney(item.paidAlloc + item.amount);
                await tx.student_charge_dues.update({
                  where: { student_charge_due_id: item.dueId },
                  data: {
                    status: newAllocated + 0.001 >= item.currentDueAmt ? 'paid' : 'partially_paid',
                    updated_at: new Date(),
                    updated_by: validActorId!,
                  },
                });
              }
            }
          }
        }

        // 4. Transition concession to 'applied' if dues were adjusted (or keep 'approved' if no unpaid dues yet)
        const finalStatus = affectedDuesCount > 0 ? 'applied' : 'approved';
        const noteMsg =
          affectedDuesCount > 0
            ? `Applied ${pct}% admission scholarship across ${affectedDuesCount} fee obligations. Total discount: INR ${totalDiscountApplied.toFixed(2)}.`
            : `Approved ${pct}% admission scholarship synced from ${app?.application_number || 'Admission'}.`;

        await tx.scholarship_concessions.update({
          where: { scholarship_concession_id: inserted.scholarship_concession_id },
          data: {
            status: finalStatus,
            ...(affectedDuesCount > 0
              ? {
                  applied_percentage: pct,
                  applied_by: validActorId!,
                  applied_at: new Date(),
                }
              : {}),
            notes: noteMsg,
            updated_at: new Date(),
            updated_by: validActorId!,
          },
        });

        await tx.scholarship_concession_approval_history.create({
          data: {
            scholarship_concession_id: inserted.scholarship_concession_id,
            action: 'approved',
            approved_percentage: pct,
            remarks: noteMsg,
            action_by: validActorId!,
            created_by: validActorId!,
            updated_by: validActorId!,
          },
        });

        return {
          scholarship_concession_id: inserted.scholarship_concession_id,
          totalDiscountApplied,
          affectedDuesCount,
        };
      },
      { maxWait: 15000, timeout: 30000 },
    );

    logger.info('[AdmissionScholarshipSyncService] Synced admission scholarship to Finance', {
      orgId: safeOrgId,
      studentId: safeStudentId,
      academicYearId,
      percentage: pct,
      discountApplied: result.totalDiscountApplied,
      affectedDuesCount: result.affectedDuesCount,
    });

    return {
      synced: true,
      already_exists: false,
      scholarship_concession_id: result.scholarship_concession_id,
      student_id: safeStudentId,
      academic_year_id: academicYearId,
      percentage: pct,
      discount_applied_amount: result.totalDiscountApplied,
      affected_dues_count: result.affectedDuesCount,
    };
  }

  /**
   * Reconciles all students in an organization who have an approved admission scholarship
   * without a corresponding Finance `scholarship_concessions` record.
   */
  public static async reconcileOrganization(orgId: string, actorUserId?: string | null) {
    const safeOrgId = toUuid(orgId);
    if (!safeOrgId) throw new Error('Valid organization ID is required');

    const candidates = await prisma.students.findMany({
      where: {
        org_id: safeOrgId,
        admissions_applications: {
          admission_decisions: {
            decision_status: 'approved',
            scholarship_percentage: { gt: 0 },
          },
        },
      },
      select: { student_id: true },
    });

    const results: ScholarshipSyncResult[] = [];
    for (const c of candidates) {
      try {
        const res = await this.syncForStudent(safeOrgId, c.student_id, actorUserId);
        results.push(res);
      } catch (err: any) {
        logger.warn('[AdmissionScholarshipSyncService] Reconciliation failed for student', {
          studentId: c.student_id,
          error: err?.message,
        });
      }
    }

    return {
      total_checked: candidates.length,
      synced_count: results.filter((r) => r.synced).length,
      already_synced_count: results.filter((r) => r.already_exists).length,
      results,
    };
  }
}
