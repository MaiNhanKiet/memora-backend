import { BadRequestException, ConflictException } from '@nestjs/common';
import type { VerifiedActor } from '@app/contracts';
import {
  parseTargetCompletion,
  requiresTargetCompletion,
} from '../../claims/domain/claim-resolution.policy';
import { ClaimSlaUseCases } from './claim-sla.use-cases';
import type {
  ClaimSlaRepository,
  StoredSlaMilestone,
  TargetCompletionCommand,
  TargetCompletionOutcome,
} from './claim-sla.repository';

const NOW = new Date('2026-12-10T03:00:00.000Z');
const CLAIM_ID = '7b0e5d0c-2f3a-4a51-9b5e-0c6f0e4d1a11';
const REQUEST_ID = '0f4b9c1e-6a2d-4c8b-8e3f-5d7a9b1c2e33';
const actor = { userId: 'manager' } as unknown as VerifiedActor;

describe('claim target completion (SLA COMPLETION)', () => {
  describe('policy', () => {
    it('requires a target for the five work decisions only', () => {
      for (const decision of [
        'APPROVE_WARRANTY',
        'APPROVE_PLAN_MAINTENANCE',
        'APPROVE_PAID_MAINTENANCE',
        'APPROVE_REWORK',
        'APPROVE_REMAKE',
      ])
        expect(requiresTargetCompletion(decision)).toBe(true);
      for (const decision of [
        'REJECT',
        'REQUEST_MORE_INFO',
        'APPROVE_RETURN',
        'CONFIRM_PROPOSAL',
      ])
        expect(requiresTargetCompletion(decision)).toBe(false);
    });

    it('accepts a future ISO date-time with offset up to 365 days', () => {
      expect(
        parseTargetCompletion('2026-12-20T17:00:00+07:00', NOW)?.toISOString(),
      ).toBe('2026-12-20T10:00:00.000Z');
      expect(parseTargetCompletion('2027-12-10T02:59:00Z', NOW)).toBeInstanceOf(
        Date,
      );
    });

    it.each([
      ['past', '2026-12-09T00:00:00Z'],
      ['now', '2026-12-10T03:00:00Z'],
      ['too far', '2027-12-11T00:00:00Z'],
      ['date only', '2026-12-20'],
      ['no offset', '2026-12-20T10:00:00'],
      ['garbage', 'soon'],
      ['impossible day', '2026-02-31T10:00:00Z'],
    ])('rejects %s', (_label, value) => {
      expect(parseTargetCompletion(value, NOW)).toBeUndefined();
    });
  });

  describe('ClaimSlaUseCases.updateTargetCompletion', () => {
    function setup(outcome: TargetCompletionOutcome) {
      const calls: TargetCompletionCommand[] = [];
      const completion: StoredSlaMilestone = {
        id: 'm1',
        claimId: CLAIM_ID,
        milestone: 'COMPLETION',
        startedAt: new Date('2026-12-01T00:00:00Z'),
        dueAt: new Date('2026-12-20T10:00:00Z'),
        pausedTotalMs: 0,
      };
      const repository = {
        updateTargetCompletion: jest.fn((command: TargetCompletionCommand) => {
          calls.push(command);
          return Promise.resolve(outcome);
        }),
        findMilestone: jest.fn(() => Promise.resolve(completion)),
      } as unknown as ClaimSlaRepository;
      const useCases = new ClaimSlaUseCases(repository, {
        orderIdsOn: () => Promise.resolve([]),
        pickupOrderIdsOn: () => Promise.resolve([]),
      });
      return { useCases, calls };
    }

    const request = {
      actor,
      claimId: CLAIM_ID.toUpperCase(),
      requestId: REQUEST_ID,
      targetCompletionAt: '2026-12-20T17:00:00+07:00',
      reason: '  Chờ đá thay thế  ',
    };

    it('passes the normalized change and returns the COMPLETION milestone', async () => {
      const { useCases, calls } = setup({
        kind: 'UPDATED',
        targetCompletionAt: new Date('2026-12-20T10:00:00Z'),
      });
      const result = await useCases.updateTargetCompletion(
        request,
        'manager',
        NOW,
      );
      expect(calls).toEqual([
        {
          claimId: CLAIM_ID,
          requestId: REQUEST_ID,
          userId: 'manager',
          targetCompletionAt: new Date('2026-12-20T10:00:00Z'),
          reason: 'Chờ đá thay thế',
          now: NOW,
        },
      ]);
      expect(result).toMatchObject({
        claimId: CLAIM_ID,
        targetCompletionAt: '2026-12-20T10:00:00.000Z',
        completion: { milestone: 'COMPLETION' },
      });
    });

    it('rejects a missing reason or an invalid date before writing', async () => {
      const { useCases, calls } = setup({
        kind: 'UPDATED',
        targetCompletionAt: NOW,
      });
      await expect(
        useCases.updateTargetCompletion({ ...request, reason: ' ' }, 'm', NOW),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        useCases.updateTargetCompletion(
          { ...request, targetCompletionAt: '2026-12-01T00:00:00Z' },
          'm',
          NOW,
        ),
      ).rejects.toThrow('CLAIM_TARGET_COMPLETION_INVALID');
      expect(calls).toHaveLength(0);
    });

    it.each([
      ['NOT_SET', 'CLAIM_TARGET_COMPLETION_NOT_SET'],
      ['CLAIM_NOT_OPEN', 'CLAIM_NOT_OPEN'],
      ['MILESTONE_MET', 'SLA_MILESTONE_MET'],
      ['REQUEST_ID_IN_USE', 'REQUEST_ID_IN_USE'],
    ] as const)('maps %s to 409 %s', async (kind, code) => {
      const { useCases } = setup({ kind });
      const error = await useCases
        .updateTargetCompletion(request, 'manager', NOW)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as Error).message).toBe(code);
    });

    it('maps CLAIM_NOT_FOUND to 404', async () => {
      const { useCases } = setup({ kind: 'CLAIM_NOT_FOUND' });
      await expect(
        useCases.updateTargetCompletion(request, 'manager', NOW),
      ).rejects.toThrow('CLAIM_NOT_FOUND');
    });
  });
});
