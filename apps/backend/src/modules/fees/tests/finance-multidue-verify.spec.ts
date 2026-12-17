import assert from 'assert';
import { PaymentRepository } from '../repositories/PaymentRepository';

async function runMultiDueVerifyTests() {
  console.log('--- Running Multi-Due Razorpay Verification & Allocation Spec ---');

  const due1 = '11111111-1111-4111-8111-111111111101';
  const due2 = '22222222-2222-4222-8222-222222222202';
  const orderId = '33333333-3333-4333-8333-333333333303';
  const txId = '44444444-4444-4444-8444-444444444404';
  const orgId = '55555555-5555-4555-8555-555555555505';
  const studentId = '66666666-6666-4666-8666-666666666606';

  // 1. Verify findPaymentOrderForVerification preserves gateway_response, failure_code, failure_message
  const mockOrderDb = {
    $queryRaw: async () => [
      {
        payment_order_id: orderId,
        student_id: studentId,
        student_charge_due_id: due1,
        order_amount: 6075,
        currency_code: 'INR',
        order_status: 'created',
        order_reference: 'ORD-TEST-001',
        order_description: 'First-Term Tuition Fee',
        order_created_at: new Date(),
        org_id: orgId,
        first_name: 'Hari',
        last_name: 'Madasu',
        admission_no: 'PROV-1234',
        payment_transaction_id: txId,
        payment_method: 'card',
        transaction_status: 'initiated',
        gateway_name: 'Razorpay',
        gateway_order_id: 'order_rzp_test_001',
        gateway_transaction_id: null,
        transaction_amount: 6075,
        transaction_created_at: new Date(),
        failure_code: null,
        failure_message: null,
        gateway_response: { due_ids: [due1, due2, due1] },
        due_amount_due: 5000,
        due_status: 'partially_paid',
        student_charge_id: '77777777-7777-4777-8777-777777777707',
        charge_description: 'Tuition Fee',
        term_name: 'Term 1',
        academic_year_name: '2026-2027',
        grade_name: 'Grade 3',
      },
    ],
  };

  const hydratedOrder = await PaymentRepository.findPaymentOrderForVerification(
    orderId,
    orgId,
    mockOrderDb,
  );
  assert.ok(hydratedOrder, 'Order must be returned');
  assert.deepStrictEqual(hydratedOrder.payment_transactions[0].gateway_response, {
    due_ids: [due1, due2, due1],
  });

  // 2. extractStoredDueIds returns deduplicated multi-due IDs instead of falling back to single due
  const extracted = PaymentRepository.extractStoredDueIds(
    hydratedOrder,
    hydratedOrder.payment_transactions[0],
  );
  assert.deepStrictEqual(extracted, [due1, due2]);
  console.log(
    '✓ Test 1 passed: findPaymentOrderForVerification + extractStoredDueIds preserve multi-due list',
  );

  // 3. findTransactionWithOrderAndDueByGatewayRef also preserves gateway_response & failure metadata
  const mockGatewayRefDb = {
    $queryRaw: async () => [
      {
        payment_transaction_id: txId,
        payment_order_id: orderId,
        payment_method: 'card',
        transaction_status: 'initiated',
        gateway_name: 'Razorpay',
        gateway_order_id: 'order_rzp_test_001',
        gateway_transaction_id: null,
        transaction_amount: 6075,
        failure_code: 'EXCEEDS_REMAINING_DUE',
        failure_message: 'Prior mismatch test',
        gateway_response: { due_ids: [due1, due2] },
        student_id: studentId,
        student_charge_due_id: due1,
        order_amount: 6075,
        order_status: 'created',
        org_id: orgId,
        due_amount_due: 5000,
        due_status: 'partially_paid',
        student_charge_id: '77777777-7777-4777-8777-777777777707',
        charge_description: 'Tuition Fee',
      },
    ],
  };

  const hydratedByGw = await PaymentRepository.findTransactionWithOrderAndDueByGatewayRef(
    'order_rzp_test_001',
    mockGatewayRefDb,
  );
  assert.strictEqual(hydratedByGw.failure_code, 'EXCEEDS_REMAINING_DUE');
  assert.deepStrictEqual(hydratedByGw.gateway_response, { due_ids: [due1, due2] });
  console.log(
    '✓ Test 2 passed: findTransactionWithOrderAndDueByGatewayRef preserves gateway_response',
  );

  // 4. Multi-due allocation plan with scholarship adjustment on due1:
  //    due1 gross = 5000, prior scholarship credit = 675 -> remaining = 4325
  //    due2 gross = 1750, prior credit = 0 -> remaining = 1750
  //    Combined remaining = 6075 -> Razorpay payment of 6075 MUST succeed cleanly!
  const mockTx = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM student_charge_dues')) {
        const dId = values[0];
        if (dId === due1) {
          return [{ student_charge_due_id: due1, amount_due: 5000, status: 'partially_paid' }];
        }
        if (dId === due2) {
          return [{ student_charge_due_id: due2, amount_due: 1750, status: 'pending' }];
        }
      }
      if (sql.includes('SUM(pa.allocated_amount)')) {
        const dId = values[0];
        return [{ total_allocated: dId === due1 ? 675 : 0 }];
      }
      return [];
    },
  };

  const exactPlan = await PaymentRepository.planMultiDueAllocations(mockTx, [due1, due2], 6075);
  assert.ok(
    !exactPlan.exceedsDue,
    'Multi-due net Q1 payment must NOT trigger EXCEEDS_REMAINING_DUE',
  );
  assert.strictEqual(exactPlan.totalRemainingAcrossDues, 6075);
  assert.deepStrictEqual(
    exactPlan.dueAllocPlan.map((d) => ({ dueId: d.dueId, allocate: d.allocate })),
    [
      { dueId: due1, allocate: 4325 },
      { dueId: due2, allocate: 1750 },
    ],
  );
  console.log(
    '✓ Test 3 passed: Multi-due net payment after scholarship allocates across all Term-1 dues (4325 + 1750 = 6075)',
  );

  // 5. True overpayment exceeding combined multi-due balance must still flag EXCEEDS_REMAINING_DUE
  const overPlan = await PaymentRepository.planMultiDueAllocations(mockTx, [due1, due2], 6500);
  assert.strictEqual(overPlan.exceedsDue, true);
  assert.strictEqual(overPlan.remainingDue, 6075);
  console.log(
    '✓ Test 4 passed: True overpayment exceeding combined balance (6500 > 6075) is caught accurately',
  );

  console.log('ALL MULTI-DUE RAZORPAY VERIFICATION TESTS PASSED!');
}

runMultiDueVerifyTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
