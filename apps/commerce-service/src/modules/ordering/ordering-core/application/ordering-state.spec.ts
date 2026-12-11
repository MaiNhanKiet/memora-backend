import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  assertOrderCancellable,
  assertValidOrderStatusTransition,
  isFinalPaymentSatisfied,
  resolveFinalQuoteVersions,
  resolveOrderNextPayment,
  resolveOrderStageGates,
  resolveP1Deadline,
} from './ordering-state';

describe('ordering-state', () => {
  describe('assertValidOrderStatusTransition', () => {
    it('should allow valid transitions', () => {
      expect(() =>
        assertValidOrderStatusTransition('AWAITING_P1', 'CANCELLED'),
      ).not.toThrow();
      expect(() =>
        assertValidOrderStatusTransition('MANUFACTURING', 'READY_FOR_DELIVERY'),
      ).not.toThrow();
    });

    it('should throw BadRequestException for invalid transitions', () => {
      expect(() =>
        assertValidOrderStatusTransition('DELIVERED', 'CANCELLED'),
      ).toThrow(BadRequestException);
      expect(() =>
        assertValidOrderStatusTransition('AWAITING_P1', 'DELIVERED'),
      ).toThrow(BadRequestException);
    });
  });

  describe('resolveFinalQuoteVersions', () => {
    const ready = {
      id: 'ring-1',
      version: {
        id: 'version-1',
        ringItemId: 'ring-1',
        status: 'REVIEW_NOT_REQUIRED',
        personalizationPackage: 'NONE',
      },
    };

    it('captures the current version of every ready ring in an All-NONE order', () => {
      expect(
        resolveFinalQuoteVersions('PENDING_FINAL_QUOTE', 'prepare', [
          ready,
          {
            id: 'ring-2',
            version: {
              ...ready.version,
              id: 'version-2',
              ringItemId: 'ring-2',
            },
          },
        ]),
      ).toEqual({ 'ring-1': 'version-1', 'ring-2': 'version-2' });
    });

    it('rejects an All-NONE order at the wrong status', () => {
      expect(() =>
        resolveFinalQuoteVersions('CANCELLED', 'prepare', [ready]),
      ).toThrow(ConflictException);
    });

    it.each([
      ['missing', null],
      [
        'not ready',
        { ...ready.version, ringItemId: 'ring-2', status: 'DRAFT' },
      ],
      ['for a different ring', ready.version],
    ])(
      'rejects the order when a second current version is %s',
      (_case, version) => {
        expect(() =>
          resolveFinalQuoteVersions('AWAITING_FINAL_CONFIRMATION', 'confirm', [
            ready,
            { id: 'ring-2', version },
          ]),
        ).toThrow(ConflictException);
      },
    );

    const fingerprint = {
      id: 'ring-2',
      version: {
        id: 'version-2',
        ringItemId: 'ring-2',
        status: 'MANAGER_APPROVED',
        personalizationPackage: 'FINGERPRINT',
        customerConfirmedAt: new Date('2026-12-09T00:00:00Z'),
      },
    };

    it('accepts mixed orders only when each current version is ready', () => {
      expect(
        resolveFinalQuoteVersions('DESIGN_IN_PROGRESS', 'prepare', [
          ready,
          fingerprint,
        ]),
      ).toEqual({ 'ring-1': 'version-1', 'ring-2': 'version-2' });
      expect(() =>
        resolveFinalQuoteVersions('DESIGN_IN_PROGRESS', 'prepare', [
          ready,
          {
            ...fingerprint,
            version: { ...fingerprint.version, status: 'SUBMITTED' },
          },
        ]),
      ).toThrow(ConflictException);
      // final-quote-two-step: a Manager-approved design no longer waits for the customer's Confirm.
      expect(
        resolveFinalQuoteVersions('DESIGN_IN_PROGRESS', 'prepare', [
          ready,
          {
            ...fingerprint,
            version: { ...fingerprint.version, customerConfirmedAt: null },
          },
        ]),
      ).toEqual({ 'ring-1': 'version-1', 'ring-2': 'version-2' });
      expect(() =>
        resolveFinalQuoteVersions('AWAITING_P1', 'prepare', [
          ready,
          fingerprint,
        ]),
      ).toThrow(ConflictException);
    });
  });

  describe('assertOrderCancellable', () => {
    it('should allow pre-production statuses and reject post-production', () => {
      expect(() => assertOrderCancellable('AWAITING_P1')).not.toThrow();
      expect(() => assertOrderCancellable('PENDING_FINAL_QUOTE')).not.toThrow();
      expect(() => assertOrderCancellable('IN_PRODUCTION')).toThrow(
        BadRequestException,
      );
    });
  });

  describe('resolveOrderStageGates', () => {
    it('should keep P1 pending and personalization skipped for All-NONE PENDING_FINAL_QUOTE', () => {
      const gates = resolveOrderStageGates(
        'PENDING_FINAL_QUOTE',
        '2026-11-25T00:00:00Z',
        false,
      );
      expect(gates.find((g) => g.stageCode === 'DEPOSIT_P1')?.status).toBe(
        'PENDING',
      );
      expect(
        gates.find((g) => g.stageCode === 'FINAL_QUOTE_APPROVAL')?.isCurrent,
      ).toBe(true);
      expect(gates[0]).toMatchObject({
        source: 'RECORDED',
        completedAt: '2026-11-25T00:00:00Z',
      });
      expect(gates.slice(1).every(({ source }) => source === 'DERIVED')).toBe(
        true,
      );
    });
  });

  describe('resolveOrderNextPayment', () => {
    const quote = {
      id: 'q-1',
      quoteNo: 'F1',
      quoteType: 'FINAL',
      status: 'ACCEPTED',
      currency: 'VND',
      totalAmount: 10000000,
      subtotalAmount: 10000000,
      deliveryAmount: 0,
      adjustmentAmount: 0,
    };
    const order = {
      id: 'order-1',
      orderNo: 'ORDER-1',
      status: 'AWAITING_P2',
      ownerCustomerIdentityId: 'customer-1',
      sourcePlanMode: 'N/A',
      currentQuote: quote,
      ringItems: [
        {
          id: 'ring-1',
          itemNo: 1,
          sourceRingDesignDraftId: 'draft-1',
          versionNo: 1,
          templateVariantId: 'tv-1',
          templateCode: 'TC',
          templateName: 'Template',
          materialName: 'Gold',
          targetSize: 10,
          personalizationPackage: 'FINGERPRINT',
          memoryEnabled: false,
        },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const deposit = {
      id: 'p1',
      paymentStage: 'DEPOSIT_P1',
      transactionType: 'PAYMENT',
      amount: 3500000,
      currency: 'VND',
      status: 'SUCCEEDED',
      requestedAt: new Date(),
    };

    it('checks final payment for completed orders using net settled credit', () => {
      const completedOrder = { ...order, status: 'COMPLETED' };
      const final = {
        ...deposit,
        id: 'p3',
        paymentStage: 'FINAL_P3',
        amount: 6500000,
      };
      expect(
        resolveOrderNextPayment(completedOrder, [deposit, final]),
      ).toBeUndefined();
      expect(isFinalPaymentSatisfied(completedOrder, [deposit, final])).toBe(
        true,
      );
      expect(
        isFinalPaymentSatisfied(completedOrder, [
          deposit,
          { ...final, status: 'PENDING' },
        ]),
      ).toBe(false);
      expect(
        isFinalPaymentSatisfied(completedOrder, [
          deposit,
          final,
          {
            ...final,
            id: 'refund',
            transactionType: 'REFUND',
            relatedTransactionId: final.id,
            amount: 1,
          },
        ]),
      ).toBe(false);
      expect(
        isFinalPaymentSatisfied(
          { ...completedOrder, currentQuote: { ...quote, status: 'ISSUED' } },
          [deposit, final],
        ),
      ).toBe(false);
    });

    it('charges only the gap to 70% and blocks a new payment when already paid', () => {
      expect(resolveOrderNextPayment(order, [deposit])).toMatchObject({
        stage: 'MILESTONE_P2',
        amountDue: 3500000,
        canPay: true,
      });
      expect(
        resolveOrderNextPayment(order, [{ ...deposit, amount: 8000000 }]),
      ).toMatchObject({
        stage: 'MILESTONE_P2',
        amountDue: 0,
        canPay: false,
      });
    });

    it('final-quote-pay-to-confirm: an FP/SW Final Quote is payable as P2 once ISSUED', () => {
      const issued = { ...order, currentQuote: { ...quote, status: 'ISSUED' } };
      expect(resolveOrderNextPayment(issued, [deposit])).toMatchObject({
        stage: 'MILESTONE_P2',
        amountDue: 3500000,
        canPay: true,
      });
      // Before publication (or for an order still waiting for a confirmation) nothing is due.
      expect(
        resolveOrderNextPayment(
          { ...issued, status: 'AWAITING_FINAL_CONFIRMATION' },
          [deposit],
        ),
      ).toBeUndefined();
    });

    it('pricing rules Q3: the delivery fee is never in P1; P2 carries it', () => {
      const withDelivery = {
        ...order,
        currentQuote: {
          ...quote,
          totalAmount: 10100000,
          deliveryAmount: 100000,
        },
      };
      expect(resolveOrderNextPayment(withDelivery, [deposit])).toMatchObject({
        stage: 'MILESTONE_P2',
        amountDue: 3600000,
      });
      const allNone = {
        ...withDelivery,
        status: 'AWAITING_P1',
        ringItems: [{ ...order.ringItems[0], personalizationPackage: 'NONE' }],
      };
      expect(resolveOrderNextPayment(allNone, [])).toMatchObject({
        stage: 'DEPOSIT_P1',
        amountDue: 3000000,
      });
    });

    it.each(['LATE', 'UNVERIFIED'])(
      'excludes a %s P1 payment from credit towards production',
      (p1Timing) => {
        expect(
          resolveOrderNextPayment(order, [
            { ...deposit, metadataJson: { p1Timing } },
          ]),
        ).toMatchObject({ paidAmount: 0, amountDue: 7000000 });
      },
    );

    it('blocks another P1 link while a paid attempt needs reconciliation', () => {
      const awaitingDeposit = {
        ...order,
        status: 'AWAITING_P1',
        currentQuote: { ...quote, quoteType: 'PROVISIONAL', status: 'ISSUED' },
      };
      expect(
        resolveOrderNextPayment(awaitingDeposit, [
          {
            ...deposit,
            quoteId: quote.id,
            metadataJson: { p1Timing: 'UNVERIFIED' },
          },
        ]),
      ).toMatchObject({ stage: 'DEPOSIT_P1', paidAmount: 0, canPay: false });
    });

    it('counts only settled PayOS payments and linked refunds for All-NONE delivery', () => {
      const delivery = {
        ...order,
        status: 'READY_FOR_HANDOVER',
        fulfillmentMode: 'DELIVERY',
        ringItems: order.ringItems.map((ring) => ({
          ...ring,
          personalizationPackage: 'NONE',
        })),
      };
      const payos = {
        ...deposit,
        id: 'paid-payos',
        provider: 'PAYOS',
        paymentMethod: 'PAYOS',
        paymentStage: 'FINAL_P3',
        amount: quote.totalAmount,
      };
      const cash = {
        ...payos,
        id: 'paid-cash',
        provider: undefined,
        paymentMethod: 'STORE_CASH',
      };
      const refund = {
        ...payos,
        id: 'refund-payos',
        transactionType: 'REFUND',
        relatedTransactionId: payos.id,
        amount: 500000,
      };
      expect(isFinalPaymentSatisfied(delivery, [cash])).toBe(false);
      expect(isFinalPaymentSatisfied(delivery, [payos])).toBe(true);
      expect(isFinalPaymentSatisfied(delivery, [payos, cash, refund])).toBe(
        false,
      );
      expect(
        resolveOrderNextPayment(delivery, [payos, cash, refund]),
      ).toMatchObject({
        stage: 'FINAL_P3',
        paidAmount: 9500000,
        amountDue: 500000,
        canPay: true,
      });
      expect(
        isFinalPaymentSatisfied({ ...delivery, fulfillmentMode: 'PICKUP' }, [
          cash,
        ]),
      ).toBe(true);
    });

    it('keeps settled P1 credit visible after the provisional quote expires', () => {
      const now = new Date('2026-11-27T12:00:00Z');
      const expiredOrder = {
        ...order,
        status: 'AWAITING_P1',
        createdAt: new Date('2026-11-26T00:00:00Z'),
        currentQuote: {
          ...quote,
          quoteType: 'PROVISIONAL',
          status: 'ISSUED',
          validUntil: new Date('2026-11-27T00:00:00Z'),
        },
      };

      expect(
        resolveOrderNextPayment(
          expiredOrder,
          [{ ...deposit, quoteId: quote.id }],
          now,
        ),
      ).toMatchObject({
        stage: 'DEPOSIT_P1',
        paidAmount: deposit.amount,
        amountDue: 0,
        canPay: false,
      });
    });

    describe('All-NONE P1 deposit', () => {
      const allNone = {
        ...order,
        status: 'AWAITING_P1',
        createdAt: new Date('2026-12-08T00:00:00Z'),
        currentQuote: {
          ...quote,
          acceptedAt: new Date('2026-12-08T10:00:00Z'),
        },
        ringItems: order.ringItems.map((ring) => ({
          ...ring,
          personalizationPackage: 'NONE',
        })),
      };

      it('asks 30% of the accepted Final Quote, due 24h after the confirmation', () => {
        const next = resolveOrderNextPayment(
          allNone,
          [],
          new Date('2026-12-08T11:00:00Z'),
        );
        expect(next).toMatchObject({
          stage: 'DEPOSIT_P1',
          amountDue: 3000000,
          paidAmount: 0,
          canPay: true,
          expiresAt: '2026-12-09T10:00:00.000Z',
        });
      });

      it('counts the manager branch deadline from the confirmation, not the order creation', () => {
        const managerBranch = {
          ...allNone,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          currentQuote: {
            ...allNone.currentQuote,
            validUntil: new Date('2026-12-08T10:30:00Z'),
          },
        };
        const next = resolveOrderNextPayment(
          managerBranch,
          [],
          new Date('2026-12-08T11:00:00Z'),
        );
        expect(next).toMatchObject({
          canPay: true,
          expiresAt: '2026-12-09T10:00:00.000Z',
        });
        expect(resolveP1Deadline(managerBranch).toISOString()).toBe(
          '2026-12-09T10:00:00.000Z',
        );
      });

      it('stops offering P1 after the deadline and once P1 is fully paid', () => {
        expect(
          resolveOrderNextPayment(
            allNone,
            [],
            new Date('2026-12-09T10:00:00Z'),
          ),
        ).toMatchObject({ canPay: false });
        expect(
          resolveOrderNextPayment(
            allNone,
            [{ ...deposit, quoteId: quote.id, amount: 3000000 }],
            new Date('2026-12-08T11:00:00Z'),
          ),
        ).toMatchObject({ stage: 'DEPOSIT_P1', amountDue: 0, canPay: false });
      });

      it('charges the remainder as FINAL_P3 at READY_FOR_HANDOVER, never FULL_PAYMENT', () => {
        expect(
          resolveOrderNextPayment(
            { ...allNone, status: 'READY_FOR_HANDOVER' },
            [{ ...deposit, quoteId: quote.id, amount: 3000000 }],
          ),
        ).toMatchObject({
          stage: 'FINAL_P3',
          paidAmount: 3000000,
          amountDue: 7000000,
          canPay: true,
        });
      });

      it('keeps the FP/SW P1 deadline from the order creation', () => {
        expect(
          resolveP1Deadline({
            ...order,
            createdAt: new Date('2026-12-01T00:00:00Z'),
            currentQuote: {
              ...quote,
              acceptedAt: new Date('2026-12-08T10:00:00Z'),
            },
          }).toISOString(),
        ).toBe('2026-12-02T00:00:00.000Z');
        expect(
          resolveOrderNextPayment(
            {
              ...order,
              status: 'AWAITING_P1',
              createdAt: new Date('2026-12-01T00:00:00Z'),
              currentQuote: {
                ...quote,
                quoteType: 'PROVISIONAL',
                status: 'ISSUED',
                validUntil: new Date('2026-12-01T09:00:00Z'),
              },
            },
            [],
            new Date('2026-12-01T10:00:00Z'),
          ),
        ).toMatchObject({
          expiresAt: '2026-12-02T00:00:00.000Z',
          canPay: true,
        });
      });
    });

    it('does not offer payment while waiting for the final quote', () => {
      expect(
        resolveOrderNextPayment(
          { ...order, status: 'PENDING_FINAL_QUOTE' },
          [],
        ),
      ).toBeUndefined();
    });

    it('charges the actual final balance net of settled refunds', () => {
      expect(
        resolveOrderNextPayment({ ...order, status: 'READY_FOR_HANDOVER' }, [
          { ...deposit, amount: 7700000 },
          {
            ...deposit,
            id: 'refund',
            transactionType: 'REFUND',
            relatedTransactionId: deposit.id,
            amount: 500000,
          },
        ]),
      ).toMatchObject({ stage: 'FINAL_P3', amountDue: 2800000 });
    });
  });
});
