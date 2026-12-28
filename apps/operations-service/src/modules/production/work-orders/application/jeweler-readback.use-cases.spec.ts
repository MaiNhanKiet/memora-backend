import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ClaimExecutionContext, VerifiedActor } from '@app/contracts';
import type { ClaimResolutionRepository } from '../../../after-sales/claims/application/claim-resolution.repository';
import type { EngravingAssetPort } from '../../../personalization/placement/application/engraving-asset.port';
import type { ObjectStoragePort } from '../../../personalization/shared/object-storage/object-storage.port';
import type { RingArTargetPort } from '../../../personalization/ar-target/application/ring-ar-target.port';
import type { OrderMilestones } from '../../../shared/order-milestones/order-milestones.port';
import {
  JewelerWorkReadsUseCases,
  historySince,
} from './jeweler-work-reads.use-cases';
import { WorkOrderExecutionUseCases } from './work-order-execution.use-cases';
import {
  ORDER_STATUS_UNKNOWN,
  WorkOrderPlanningUseCases,
} from './work-order-planning.use-cases';
import type {
  AssignedWorkOrderRecord,
  JewelerAuthorization,
  ProductionMaterials,
  WorkOrderRepository,
} from './work-order.repository';

const JEWELER = randomUUID();
const WORK_ORDER = randomUUID();
const ORDER = randomUUID();
const CLAIM = randomUUID();
const ACTOR: VerifiedActor = { userId: JEWELER };

function record(
  overrides: Partial<AssignedWorkOrderRecord> = {},
): AssignedWorkOrderRecord {
  return {
    workOrderId: WORK_ORDER,
    orderId: ORDER,
    ringItemId: randomUUID(),
    attemptId: randomUUID(),
    lockId: randomUUID(),
    packageId: randomUUID(),
    status: 'IN_PROGRESS',
    attemptStatus: 'IN_PROGRESS',
    ringItemVersionId: randomUUID(),
    templateVariantId: randomUUID(),
    targetSize: 12,
    steps: [],
    incidents: [],
    originalPackage: {
      packageId: randomUUID(),
      packageVersion: 2,
      ringItemVersionId: randomUUID(),
      lockId: randomUUID(),
      source: 'LOCK',
      personalizationPackage: 'FINGERPRINT',
    },
    ...overrides,
  };
}

function claimContext(
  overrides: Partial<ClaimExecutionContext> = {},
): ClaimExecutionContext {
  return {
    claimId: CLAIM,
    orderId: ORDER,
    ringItemId: randomUUID(),
    ringItemVersionId: randomUUID(),
    status: 'RESOLUTION_IN_PROGRESS',
    ownerIdentityId: randomUUID(),
    holder: 'JEWELER',
    holderUserId: JEWELER,
    decisionEventId: 'decision-1',
    approvedAmount: 500000,
    ...overrides,
  };
}

describe('WorkOrderPlanningUseCases.get (Plan C jeweler read-back)', () => {
  function setup(work: AssignedWorkOrderRecord) {
    const workOrders = {
      get: jest.fn().mockResolvedValue(work),
    } as unknown as WorkOrderRepository;
    const orders = {
      getProductionContext: jest.fn(),
      getClaimFinanceStatus: jest.fn(),
    };
    const claims = { getContext: jest.fn() };
    const engraving = {
      presignEngravingAsset: jest.fn().mockResolvedValue('https://signed/svg'),
    };
    const useCases = new WorkOrderPlanningUseCases(
      workOrders,
      orders as unknown as OrderMilestones,
      {} as ProductionMaterials,
      claims as unknown as ClaimResolutionRepository,
      {} as JewelerAuthorization,
      engraving as unknown as EngravingAssetPort,
      storage as unknown as ObjectStoragePort,
      {} as RingArTargetPort,
    );
    return { useCases, orders, claims };
  }
  const storage = {
    presignGet: jest.fn((key: string) =>
      Promise.resolve({
        url: `https://storage.example/${key}`,
        expiresAt: new Date('2026-12-11T10:05:00.000Z'),
      }),
    ),
  };

  it('J-BE-08: presigns the photos of the QC round and of the corrective source', async () => {
    const photo = (id: string) => ({
      evidenceId: id,
      key: `production/qc-evidence/${id}`,
      contentType: 'image/jpeg' as const,
      sizeBytes: 10,
      checksum: 'c',
    });
    const { useCases, orders } = setup({
      ...record(),
      qcRound: {
        attemptId: 'a',
        attemptNo: 1,
        round: 1,
        awaitingQc: false,
        qcResultId: 'q1',
        result: 'FAIL',
      },
      correctiveContext: {
        kind: 'REWORK',
        sourceType: 'QC',
        sourceQcResultId: 'q0',
      },
      qcEvidence: { round: [photo('r1')], source: [photo('s1')] },
    });
    orders.getProductionContext.mockResolvedValue({
      status: 'IN_PRODUCTION',
      items: [],
    });
    const detail = await useCases.get(WORK_ORDER, JEWELER);
    expect(detail.qcRound?.evidence).toEqual([
      expect.objectContaining({
        evidenceId: 'r1',
        url: 'https://storage.example/production/qc-evidence/r1',
        expiresAt: '2026-12-11T10:05:00.000Z',
      }),
    ]);
    expect(detail.correctiveContext?.evidence).toEqual([
      expect.objectContaining({ evidenceId: 's1' }),
    ]);
    expect(detail).not.toHaveProperty('qcEvidence');
    expect(JSON.stringify(detail)).not.toContain('"key"');
  });

  it('reads the order status from Commerce and marks it UNKNOWN when Commerce does not answer', async () => {
    const { useCases, orders } = setup(record());
    orders.getProductionContext.mockResolvedValueOnce({
      status: 'IN_PRODUCTION',
      items: [],
    });
    await expect(useCases.get(WORK_ORDER, JEWELER)).resolves.toMatchObject({
      orderStatus: 'IN_PRODUCTION',
    });
    orders.getProductionContext.mockRejectedValueOnce(
      new ServiceUnavailableException(),
    );
    await expect(useCases.get(WORK_ORDER, JEWELER)).resolves.toMatchObject({
      orderStatus: ORDER_STATUS_UNKNOWN,
    });
  });

  it('puts the presigned locked engraving on the original package', async () => {
    const { useCases, orders } = setup(
      record({
        engraving: {
          sourceType: 'FINGERPRINT',
          placement: {
            surfaceId: 's',
            surfaceType: 'INNER',
            centerVMm: 1,
            widthMm: 2,
            heightMm: 3,
            rotationDeg: 0,
          },
          placementHash: 'h',
          mappingVersion: 'v1',
          vectorAssetKey: 'locked/key.svg',
        },
      }),
    );
    orders.getProductionContext.mockRejectedValue(new Error('down'));
    const detail = await useCases.get(WORK_ORDER, JEWELER);
    expect(detail.originalPackage).toMatchObject({
      source: 'LOCK',
      packageVersion: 2,
      engraving: { svgUrl: 'https://signed/svg' },
    });
    expect(JSON.stringify(detail)).not.toContain('locked/key.svg');
  });

  it('keeps a NONE ring without engraving', async () => {
    const { useCases, orders } = setup(record());
    orders.getProductionContext.mockRejectedValue(new Error('down'));
    const detail = await useCases.get(WORK_ORDER, JEWELER);
    expect(detail.engraving).toBeUndefined();
    expect(detail.originalPackage?.engraving).toBeUndefined();
  });

  it('adds the claim context of a claim Work Order without amounts or the internal claim type field', async () => {
    const { useCases, orders, claims } = setup(
      record({ claimId: CLAIM, claimType: 'PAID_SERVICE' }),
    );
    orders.getProductionContext.mockRejectedValue(new Error('down'));
    claims.getContext.mockResolvedValue(
      claimContext({ processingStatus: 'WAITING_SERVICE_QUOTE' }),
    );
    orders.getClaimFinanceStatus.mockRejectedValue(
      new ServiceUnavailableException(),
    );
    const detail = await useCases.get(WORK_ORDER, JEWELER);
    expect(detail.claimContext).toEqual({
      claimType: 'PAID_SERVICE',
      custodyHolder: 'JEWELER',
      holderIsMe: true,
      blockers: ['SERVICE_QUOTE_STATUS_UNKNOWN'],
    });
    expect(detail).not.toHaveProperty('claimType');
    expect(JSON.stringify(detail)).not.toContain('500000');
  });

  it('drops the claim context when the claim cannot be read', async () => {
    const { useCases, orders, claims } = setup(
      record({ claimId: CLAIM, claimType: 'WARRANTY' }),
    );
    orders.getProductionContext.mockRejectedValue(new Error('down'));
    claims.getContext.mockRejectedValue(new NotFoundException());
    const detail = await useCases.get(WORK_ORDER, JEWELER);
    expect(detail.claimContext).toBeUndefined();
  });
});

describe('WorkOrderExecutionUseCases claim gates (unchanged by J-04)', () => {
  function setup(claim: ClaimExecutionContext, paid: boolean) {
    const workOrders = {
      findClaimWorkOrder: jest.fn().mockResolvedValue(CLAIM),
      start: jest.fn(),
    };
    const orders = {
      getClaimFinanceStatus: jest
        .fn()
        .mockResolvedValue({ paid, decisionEventId: 'decision-1' }),
    };
    return {
      workOrders,
      useCases: new WorkOrderExecutionUseCases(
        workOrders as unknown as WorkOrderRepository,
        {
          getContext: jest.fn().mockResolvedValue(claim),
        } as unknown as ClaimResolutionRepository,
        orders as unknown as OrderMilestones,
        {} as ProductionMaterials,
      ),
    };
  }

  it('still rejects start without custody or with an unpaid quote, with the same messages', async () => {
    const custody = setup(claimContext({ holderUserId: randomUUID() }), true);
    await expect(custody.useCases.start(WORK_ORDER, JEWELER)).rejects.toThrow(
      new ConflictException('Claim work requires verified jeweler custody'),
    );
    const unpaid = setup(
      claimContext({ processingStatus: 'WAITING_SERVICE_QUOTE' }),
      false,
    );
    await expect(unpaid.useCases.start(WORK_ORDER, JEWELER)).rejects.toThrow(
      'The current approved service quote must remain paid',
    );
    expect(unpaid.workOrders.start).not.toHaveBeenCalled();
  });
});

describe('JewelerWorkReadsUseCases', () => {
  function setup() {
    const reads = {
      findMaterialScope: jest.fn(),
      listHistory: jest.fn().mockResolvedValue({ items: [] }),
      getHistory: jest.fn(),
    };
    const materials = { listAttemptMaterials: jest.fn() };
    const orders = { getProductionContext: jest.fn() };
    const storage = {
      presignGet: jest.fn((key: string) =>
        Promise.resolve({
          url: `https://storage.example/${key}?sig=1`,
          expiresAt: new Date('2026-12-11T10:05:00.000Z'),
        }),
      ),
    };
    return {
      reads,
      materials,
      orders,
      storage,
      useCases: new JewelerWorkReadsUseCases(
        reads,
        materials as unknown as ProductionMaterials,
        orders as unknown as OrderMilestones,
        storage as unknown as ObjectStoragePort,
      ),
    };
  }

  it('asks Commerce for the scoped attempt and merges it with the plan', async () => {
    const { useCases, reads, materials } = setup();
    const allocationId = randomUUID();
    const scope = {
      workOrderId: WORK_ORDER,
      orderId: ORDER,
      ringItemId: randomUUID(),
      attemptId: randomUUID(),
      planned: [
        {
          allocationId,
          kind: 'RING_BLANK',
          quantity: 1,
          stepId: randomUUID(),
          stepCode: 'CASTING',
        },
      ],
      shortageReports: [],
    };
    reads.findMaterialScope.mockResolvedValue(scope);
    materials.listAttemptMaterials.mockResolvedValue({
      materials: [
        {
          allocationId,
          kind: 'RING_BLANK',
          quantity: 1,
          status: 'ALLOCATED',
          consumedQuantity: 0,
          allocatedAt: '2026-12-10T00:00:00Z',
        },
      ],
    });
    const result = await useCases.materialsOf(WORK_ORDER, ACTOR, JEWELER);
    expect(reads.findMaterialScope).toHaveBeenCalledWith(WORK_ORDER, JEWELER);
    expect(materials.listAttemptMaterials).toHaveBeenCalledWith({
      actor: ACTOR,
      orderId: ORDER,
      ringItemId: scope.ringItemId,
      attemptId: scope.attemptId,
    });
    expect(result.materials).toEqual([
      expect.objectContaining({ allocationId, missingQuantity: 0 }),
    ]);
  });

  it('fails instead of returning an empty list when Commerce is unavailable', async () => {
    const { useCases, reads, materials } = setup();
    reads.findMaterialScope.mockResolvedValue({
      workOrderId: WORK_ORDER,
      orderId: ORDER,
      ringItemId: randomUUID(),
      attemptId: randomUUID(),
      planned: [],
      shortageReports: [],
    });
    materials.listAttemptMaterials.mockRejectedValue(
      new ServiceUnavailableException(),
    );
    await expect(
      useCases.materialsOf(WORK_ORDER, ACTOR, JEWELER),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('does not ask Commerce for a Work Order outside the assignment', async () => {
    const { useCases, reads, materials } = setup();
    reads.findMaterialScope.mockRejectedValue(new NotFoundException());
    await expect(
      useCases.materialsOf(WORK_ORDER, ACTOR, JEWELER),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(materials.listAttemptMaterials).not.toHaveBeenCalled();
  });

  it('reads 90 days of history and validates the page', async () => {
    const { useCases, reads } = setup();
    const now = new Date('2026-12-10T00:00:00Z');
    await useCases.history({ page: 2, limit: 10 }, JEWELER, now);
    expect(reads.listHistory).toHaveBeenCalledWith(
      JEWELER,
      new Date('2026-09-11T00:00:00Z'),
      2,
      10,
    );
    expect(historySince(now).toISOString()).toBe('2026-09-11T00:00:00.000Z');
    await expect(
      useCases.history({ page: 0, limit: 10 }, JEWELER),
    ).rejects.toThrow('Invalid Work Order history page');
    await expect(useCases.historyDetail('nope', JEWELER)).rejects.toThrow(
      'Invalid Work Order id',
    );
  });

  it('J-BE-06: labels items from one Commerce read per order and drops the version id', async () => {
    const { useCases, reads, orders } = setup();
    const [orderId, ringItemId, version] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    const item = {
      workOrderId: randomUUID(),
      orderId,
      ringItemId,
      ringItemVersionId: version,
      personalizationPackage: 'SOUNDWAVE',
      qcSummary: {
        qcResultId: 'q1',
        round: 1,
        qcType: 'FINAL',
        result: 'PASS',
        inspectedAt: 't',
      },
    };
    reads.listHistory.mockResolvedValue({
      items: [item, { ...item, workOrderId: randomUUID() }],
      page: 1,
      limit: 20,
      total: 2,
    });
    orders.getProductionContext.mockResolvedValue({
      orderNumber: 'ORD-1',
      items: [
        {
          ringItemId,
          ringItemVersionId: version,
          templateName: 'Memora Bar Ring',
          materialName: 'Yellow Gold 18K',
          templateImageUrl:
            'https://cdn.memora.style/templates/t/gallery/a.png',
        },
      ],
    });
    const result = await useCases.history({ page: 1, limit: 20 }, JEWELER);
    expect(orders.getProductionContext).toHaveBeenCalledTimes(1);
    expect(result.items[0]).toMatchObject({
      orderNo: 'ORD-1',
      templateName: 'Memora Bar Ring',
      materialName: 'Yellow Gold 18K',
      // J-BE-03: catalog reference picture of the template.
      thumbnailUrl: 'https://cdn.memora.style/templates/t/gallery/a.png',
      thumbnailKind: 'CATALOG_REFERENCE',
      personalizationPackage: 'SOUNDWAVE',
      qcSummary: { round: 1, result: 'PASS' },
    });
    expect(result.items[0]).not.toHaveProperty('ringItemVersionId');
  });

  it('J-BE-08: presigns the photos of visible QC rounds and never returns the keys', async () => {
    const { useCases, reads, orders, storage } = setup();
    orders.getProductionContext.mockRejectedValue(new Error('down'));
    const stored = {
      evidenceId: 'e1',
      key: 'production/qc-evidence/a/r/e1.jpg/abc',
      contentType: 'image/jpeg',
      sizeBytes: 1200,
      checksum: 'abc',
    };
    reads.getHistory.mockResolvedValue({
      workOrder: { workOrderId: WORK_ORDER, orderId: 'o', ringItemId: 'r' },
      assignments: [],
      steps: [],
      qcRounds: [
        {
          qcResultId: 'q1',
          round: 1,
          qcType: 'FINAL',
          result: 'FAIL',
          inspectedAt: 't',
          storedEvidence: [stored],
        },
        {
          qcResultId: 'q2',
          round: 2,
          qcType: 'FINAL',
          result: 'PASS',
          inspectedAt: 't',
        },
      ],
      lineage: [],
    });
    const detail = await useCases.historyDetail(WORK_ORDER, JEWELER);
    expect(detail.qcRounds[0].evidence).toEqual([
      {
        evidenceId: 'e1',
        contentType: 'image/jpeg',
        sizeBytes: 1200,
        url: `https://storage.example/${stored.key}?sig=1`,
        expiresAt: '2026-12-11T10:05:00.000Z',
      },
    ]);
    expect(detail.qcRounds[1]).not.toHaveProperty('evidence');
    expect(JSON.stringify(detail)).not.toContain('storedEvidence');
    expect(storage.presignGet).toHaveBeenCalledWith(stored.key, {
      contentType: 'image/jpeg',
      expiresInSeconds: 300,
    });
  });

  it('J-BE-08: drops the photos, not the read, when storage fails', async () => {
    const { useCases, reads, orders, storage } = setup();
    orders.getProductionContext.mockRejectedValue(new Error('down'));
    storage.presignGet.mockRejectedValue(new Error('storage down'));
    reads.getHistory.mockResolvedValue({
      workOrder: { workOrderId: WORK_ORDER, orderId: 'o', ringItemId: 'r' },
      assignments: [],
      steps: [],
      qcRounds: [
        {
          qcResultId: 'q1',
          round: 1,
          qcType: 'FINAL',
          result: 'FAIL',
          inspectedAt: 't',
          storedEvidence: [
            {
              evidenceId: 'e1',
              key: 'k',
              contentType: 'image/png',
              sizeBytes: 1,
              checksum: 'c',
            },
          ],
        },
      ],
      lineage: [],
    });
    const detail = await useCases.historyDetail(WORK_ORDER, JEWELER);
    expect(detail.qcRounds[0]).not.toHaveProperty('evidence');
    expect(detail.qcRounds[0]).toMatchObject({ round: 1, result: 'FAIL' });
  });

  it('J-BE-06: keeps the items when Commerce does not answer', async () => {
    const { useCases, reads, orders } = setup();
    reads.listHistory.mockResolvedValue({
      items: [
        {
          workOrderId: 'w',
          orderId: 'o',
          ringItemId: 'r',
          ringItemVersionId: 'v',
        },
      ],
      page: 1,
      limit: 20,
      total: 1,
    });
    orders.getProductionContext.mockRejectedValue(new Error('down'));
    const result = await useCases.history({ page: 1, limit: 20 }, JEWELER);
    expect(result.items).toEqual([
      { workOrderId: 'w', orderId: 'o', ringItemId: 'r' },
    ]);
  });
});
