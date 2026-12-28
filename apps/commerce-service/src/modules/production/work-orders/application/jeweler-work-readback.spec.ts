import { randomUUID } from 'node:crypto';
import type { ProductionAttemptMaterial } from '@app/contracts';
import { claimWorkContext } from './claim-work-context';
import {
  markContinuable,
  mergeMaterialLines,
  qcRoundOf,
  type PlannedMaterial,
} from './jeweler-work-readback';

const ME = randomUUID();

describe('markContinuable (J-05c)', () => {
  it('lets a resolved incident continue only when no other incident is pending on its step', () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const result = markContinuable([
      { stepId: a, status: 'RESOLVED' },
      { stepId: a, status: 'PENDING' },
      { stepId: b, status: 'RESOLVED' },
    ]);
    expect(result.map((incident) => incident.canContinue)).toEqual([
      false,
      false,
      true,
    ]);
  });
});

describe('qcRoundOf (J-05a)', () => {
  const work = {
    workOrderId: randomUUID(),
    attemptId: randomUUID(),
    attemptNo: 1,
    attemptStatus: 'AWAITING_QC',
  };

  it('is absent until the Work Order is completed', () => {
    expect(qcRoundOf(work, [])).toBeUndefined();
  });

  it('awaits the next round after the attempt earlier rounds (REWORK reuses the attempt)', () => {
    const round = qcRoundOf({ ...work, completedAt: '2026-12-10T00:00:00Z' }, [
      {
        id: randomUUID(),
        workOrderId: randomUUID(),
        result: 'FAIL',
        inspectedAt: '2026-12-09T00:00:00Z',
      },
    ]);
    expect(round).toEqual({
      attemptId: work.attemptId,
      attemptNo: 1,
      round: 2,
      awaitingQc: true,
    });
  });

  it('reports the result that judged this Work Order with its round', () => {
    const qcId = randomUUID();
    const round = qcRoundOf(
      {
        ...work,
        attemptStatus: 'COMPLETED',
        completedAt: '2026-12-10T00:00:00Z',
      },
      [
        {
          id: qcId,
          workOrderId: work.workOrderId,
          result: 'PASS',
          inspectedAt: '2026-12-11T00:00:00Z',
        },
      ],
    );
    expect(round).toMatchObject({
      round: 1,
      awaitingQc: false,
      qcResultId: qcId,
      result: 'PASS',
    });
  });
});

describe('mergeMaterialLines (J-01)', () => {
  const stepId = randomUUID();
  const planned = (allocationId: string, quantity = 1): PlannedMaterial => ({
    allocationId,
    kind: 'RING_BLANK',
    quantity,
    stepId,
    stepCode: 'CASTING',
  });
  const actual = (
    allocationId: string,
    status: string,
    consumedQuantity = 0,
  ): ProductionAttemptMaterial => ({
    allocationId,
    kind: 'GEMSTONE',
    quantity: 2,
    status,
    gemstoneOptionId: randomUUID(),
    consumedQuantity,
    allocatedAt: '2026-12-10T00:00:00Z',
    quantityUnit: 'PIECE',
  });

  it('compares the plan with Commerce and keeps later allocations as ADDITIONAL', () => {
    const [kept, released, extra] = [randomUUID(), randomUUID(), randomUUID()];
    const lines = mergeMaterialLines(
      [planned(kept, 2), planned(released, 2)],
      [
        actual(kept, 'CONSUMED', 2),
        actual(released, 'RELEASED'),
        actual(extra, 'ALLOCATED'),
      ],
    );
    expect(lines).toEqual([
      expect.objectContaining({
        allocationId: kept,
        source: 'PLANNED',
        stepId,
        plannedQuantity: 2,
        allocatedQuantity: 2,
        consumedQuantity: 2,
        missingQuantity: 0,
        allocationStatus: 'CONSUMED',
      }),
      expect.objectContaining({
        allocationId: released,
        allocatedQuantity: 0,
        missingQuantity: 2,
        allocationStatus: 'RELEASED',
      }),
      expect.objectContaining({
        allocationId: extra,
        source: 'ADDITIONAL',
        plannedQuantity: 0,
        allocatedQuantity: 2,
        missingQuantity: 0,
      }),
    ]);
  });

  it('reports a planned allocation Commerce does not know as missing', () => {
    const id = randomUUID();
    const [line] = mergeMaterialLines([planned(id)], []);
    expect(line).toMatchObject({ allocatedQuantity: 0, missingQuantity: 1 });
    expect(line).not.toHaveProperty('allocationStatus');
    expect(line).not.toHaveProperty('quantityUnit');
  });

  it('J-BE-04: copies the Commerce identity of a certified stone, planned or additional', () => {
    const [plannedId, extraId] = [randomUUID(), randomUUID()];
    const stone = {
      ...actual(plannedId, 'ALLOCATED'),
      kind: 'CERTIFIED_GEMSTONE',
      displayName: 'Kim cương tròn 3 ly',
      specification: 'Diamond, Round, 3x3 mm, color F, clarity VS1',
      stockCode: 'CG-0001',
      certificateProvider: 'GIA',
      certificateNumber: '2141234567',
    };
    const lines = mergeMaterialLines(
      [planned(plannedId)],
      [stone, { ...stone, allocationId: extraId }],
    );
    for (const line of lines)
      expect(line).toMatchObject({
        displayName: 'Kim cương tròn 3 ly',
        specification: 'Diamond, Round, 3x3 mm, color F, clarity VS1',
        quantityUnit: 'PIECE',
        stockCode: 'CG-0001',
        certificateProvider: 'GIA',
        certificateNumber: '2141234567',
      });
  });
});

describe('claimWorkContext (J-04)', () => {
  const base = {
    status: 'RESOLUTION_IN_PROGRESS',
    holder: 'JEWELER',
    holderUserId: ME,
    decisionEventId: 'decision-1',
    serviceCode: 'RESIZE',
    requestedSize: 12,
  };

  it('has no blockers when the jeweler holds the ring of a claim being resolved', () => {
    expect(
      claimWorkContext({ claim: base, claimType: 'WARRANTY', jewelerId: ME }),
    ).toEqual({
      claimType: 'WARRANTY',
      serviceCode: 'RESIZE',
      targetSize: 12,
      custodyHolder: 'JEWELER',
      holderIsMe: true,
      blockers: [],
    });
  });

  it('J-BE-05: adds the approved decision, the original size of a resize and QC sizes', () => {
    expect(
      claimWorkContext({
        claim: {
          ...base,
          decisionCode: 'WARRANTY_APPROVED',
          decisionReason: 'Lỗi chế tác, nới size miễn phí',
        },
        claimType: 'WARRANTY',
        jewelerId: ME,
        packageSize: 11,
        qcSizes: { measuredSizeBefore: 11, measuredSizeAfter: 12 },
      }),
    ).toEqual({
      claimType: 'WARRANTY',
      serviceCode: 'RESIZE',
      approvedDecisionCode: 'WARRANTY_APPROVED',
      approvedDecisionReason: 'Lỗi chế tác, nới size miễn phí',
      targetSize: 12,
      originalSize: 11,
      measuredSizeBefore: 11,
      measuredSizeAfter: 12,
      custodyHolder: 'JEWELER',
      holderIsMe: true,
      blockers: [],
    });
  });

  it('J-BE-05: no size data for a service that is not a resize', () => {
    const context = claimWorkContext({
      claim: {
        ...base,
        serviceCode: 'STANDARD_POLISHING',
        requestedSize: undefined,
        decisionCode: 'WARRANTY_APPROVED',
      },
      claimType: 'WARRANTY',
      jewelerId: ME,
      packageSize: 11,
    });
    expect(context).toMatchObject({
      serviceCode: 'STANDARD_POLISHING',
      approvedDecisionCode: 'WARRANTY_APPROVED',
    });
    expect(context).not.toHaveProperty('originalSize');
    expect(context).not.toHaveProperty('targetSize');
  });

  it('lists the claim gates of requireClaimWork with stable codes and no amounts', () => {
    const context = claimWorkContext({
      claim: {
        ...base,
        status: 'IN_REVIEW',
        holderUserId: randomUUID(),
        processingStatus: 'WAITING_SERVICE_QUOTE',
      },
      claimType: 'PAID_SERVICE',
      jewelerId: ME,
      finance: { paid: true, decisionEventId: 'older-decision' },
    });
    expect(context).toMatchObject({
      holderIsMe: false,
      quotePaid: false,
      blockers: [
        'CLAIM_NOT_IN_RESOLUTION',
        'RING_NOT_HELD_BY_ME',
        'SERVICE_QUOTE_UNPAID',
      ],
    });
    expect(JSON.stringify(context)).not.toMatch(/amount/i);
  });

  it('reports an unknown quote status when Commerce did not answer', () => {
    const context = claimWorkContext({
      claim: { ...base, processingStatus: 'WAITING_SERVICE_QUOTE' },
      claimType: 'PAID_SERVICE',
      jewelerId: ME,
      finance: 'UNAVAILABLE',
    });
    expect(context.quotePaid).toBeUndefined();
    expect(context.blockers).toEqual(['SERVICE_QUOTE_STATUS_UNKNOWN']);
  });

  it('shows NONE before any custody event', () => {
    const context = claimWorkContext({
      claim: { ...base, holder: undefined, holderUserId: undefined },
      claimType: 'WARRANTY',
      jewelerId: ME,
    });
    expect(context).toMatchObject({
      custodyHolder: 'NONE',
      holderIsMe: false,
      blockers: ['RING_NOT_HELD_BY_ME'],
    });
  });
});
