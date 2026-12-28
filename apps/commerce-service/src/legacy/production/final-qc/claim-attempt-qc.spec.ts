import { NotFoundException } from '@nestjs/common';
import type { LegacyPrismaService } from '../../../persistence/legacy-prisma/legacy-prisma.service';
import type { FinalQcRepository } from './application/final-qc.repository';
import { FinalQcUseCases } from './application/final-qc.use-cases';
import { PrismaFinalQcRepository } from './infrastructure/prisma-final-qc.repository';

const CLAIM = 'c1111111-1111-4111-8111-111111111111';
const CLAIM_ATTEMPT = 'a2222222-2222-4222-8222-222222222222';
const ORDER_ATTEMPT = 'a1111111-1111-4111-8111-111111111111';
const CLAIM_WORK = 'w2222222-2222-4222-8222-222222222222';
const ORDER_WORK = 'w1111111-1111-4111-8111-111111111111';
const RUN = 'l2222222-2222-4222-8222-222222222222';

const placement = {
  sourceType: 'FINGERPRINT',
  placementHash: 'hash',
  surfaceId: 'inner',
  surfaceType: 'CYLINDER',
  centerVMm: 1,
  widthMm: 4,
  heightMm: 2,
  rotationDeg: 0,
};
const work = (id: string, claimId: string | null, svg: string) => ({
  id,
  claim_id: claimId,
  production_packages: {
    laser_svg_asset_key: svg,
    placement_snapshot_json: placement,
    mapping_version: 'v1',
  },
  work_order_steps: [
    { id: id + '-laser', step_data_json: { laserExecutionId: RUN } },
  ],
});
// The original order's Work Order and the claim's own Work Order of the remake attempt.
const WORKS = [
  work(ORDER_WORK, null, 'engraving/original.svg'),
  work(CLAIM_WORK, CLAIM, 'engraving/claim.svg'),
];

function repository(attempts: Record<string, string | null>) {
  const prisma = {
    production_attempts: {
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          where.id in attempts
            ? { id: where.id, claim_id: attempts[where.id] }
            : null,
        ),
      ),
    },
    qc_results: { findMany: jest.fn().mockResolvedValue([]) },
    work_orders: {
      findFirst: jest.fn(({ where }: { where: { claim_id: string | null } }) =>
        Promise.resolve(
          WORKS.find(({ claim_id }) => claim_id === where.claim_id) ?? null,
        ),
      ),
      findMany: jest.fn(
        ({
          where,
        }: {
          where: { id?: { in: string[] }; claim_id?: string | null };
        }) =>
          Promise.resolve(
            WORKS.filter(
              (row) =>
                (!where.id || where.id.in.includes(row.id)) &&
                row.claim_id === (where.claim_id ?? null),
            ),
          ),
      ),
    },
    laser_executions: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: RUN,
          work_order_step_id: CLAIM_WORK + '-laser',
          result: 'SUCCESS',
          started_at: new Date('2026-12-10T01:00:00.000Z'),
          completed_at: new Date('2026-12-10T01:05:00.000Z'),
          measured_depth_mm: null,
          depth_measurement_method: null,
          machine_code: 'LASER-1',
        },
      ]),
    },
  };
  return {
    prisma,
    repository: new PrismaFinalQcRepository(
      prisma as unknown as LegacyPrismaService,
    ),
  };
}

describe('08 QC history of a claim attempt', () => {
  it('reads the after-sales QC of the claim instead of 404', async () => {
    const { prisma, repository: target } = repository({
      [CLAIM_ATTEMPT]: CLAIM,
    });
    prisma.qc_results.findMany.mockResolvedValue([
      {
        id: 'q2222222-2222-4222-8222-222222222222',
        work_order_id: CLAIM_WORK,
        result: 'FAIL',
        checklist_json: {
          design: true,
          gemstone: true,
          size: true,
          finishing: false,
          safety: true,
          evidence: [
            {
              key: 'production/qc-evidence/claim/photo.jpg',
              evidenceId: 'p1',
              contentType: 'image/jpeg',
              sizeBytes: 10,
              checksum: 'x',
            },
          ],
        },
        notes: 'Trầy',
        inspected_at: new Date('2026-12-10T02:00:00.000Z'),
        disposition: null,
        reviewer_user_id: 'reviewer',
      },
    ]);
    const rows = await target.listQcResults(CLAIM_ATTEMPT);
    expect(prisma.qc_results.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          production_attempt_id: CLAIM_ATTEMPT,
          claim_id: CLAIM,
          qc_type: 'AFTER_SALES',
        },
      }),
    );
    expect(rows).toEqual([
      expect.objectContaining({
        workOrderId: CLAIM_WORK,
        evidence: [
          expect.objectContaining({
            key: 'production/qc-evidence/claim/photo.jpg',
          }),
        ],
      }),
    ]);
    await expect(target.findAttemptClaimId(CLAIM_ATTEMPT)).resolves.toBe(CLAIM);
  });

  it('shows the engraving of the claim Work Order, never the original order', async () => {
    const { repository: target } = repository({ [CLAIM_ATTEMPT]: CLAIM });
    const evidence = await target.findEngravingEvidence(CLAIM_ATTEMPT);
    expect(evidence.engraving?.vectorAssetKey).toBe('engraving/claim.svg');
    expect(evidence.laserExecution).toMatchObject({
      executionId: RUN,
      machineCode: 'LASER-1',
    });
  });

  it('claim work that does not re-engrave shows no engraving', async () => {
    const { prisma, repository: target } = repository({
      [CLAIM_ATTEMPT]: CLAIM,
    });
    prisma.work_orders.findFirst.mockResolvedValue({
      id: CLAIM_WORK,
      work_order_steps: [],
    } as never);
    await expect(target.findEngravingEvidence(CLAIM_ATTEMPT)).resolves.toEqual(
      {},
    );
  });

  it('an original-order attempt keeps Final QC of the order and has no claim', async () => {
    const { prisma, repository: target } = repository({
      [ORDER_ATTEMPT]: null,
    });
    await target.listQcResults(ORDER_ATTEMPT);
    expect(prisma.qc_results.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          production_attempt_id: ORDER_ATTEMPT,
          claim_id: null,
          qc_type: 'FINAL',
        },
      }),
    );
    await expect(target.findAttemptClaimId(ORDER_ATTEMPT)).resolves.toBe(
      undefined,
    );
  });

  it('an unknown attempt is 404', async () => {
    const { repository: target } = repository({});
    await expect(target.listQcResults(CLAIM_ATTEMPT)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('the response carries claimId only for a claim attempt', async () => {
    const make = (claimId: string | undefined) =>
      new FinalQcUseCases(
        {
          findAttemptClaimId: jest.fn().mockResolvedValue(claimId),
          listQcResults: jest.fn().mockResolvedValue([]),
          findEngravingEvidence: jest.fn().mockResolvedValue({}),
        } as unknown as FinalQcRepository,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
    await expect(
      make(CLAIM).listAttemptResults({
        actor: { userId: 'u' },
        attemptId: CLAIM_ATTEMPT,
      }),
    ).resolves.toEqual({ results: [], claimId: CLAIM });
    await expect(
      make(undefined).listAttemptResults({
        actor: { userId: 'u' },
        attemptId: ORDER_ATTEMPT,
      }),
    ).resolves.toEqual({ results: [] });
  });
});
