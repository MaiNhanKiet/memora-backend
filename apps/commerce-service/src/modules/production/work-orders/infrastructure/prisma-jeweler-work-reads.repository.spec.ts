import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaJewelerWorkReadsRepository } from './prisma-jeweler-work-reads.repository';

const ME = randomUUID();
const WORK = randomUUID();
const ATTEMPT = randomUUID();
const SINCE = new Date('2026-09-11T00:00:00Z');

function historyRow(assignment: {
  status: string;
  assigned_at: Date;
  unassigned_at: Date | null;
}) {
  return {
    id: WORK,
    work_order_no: 'WO-1',
    order_id: randomUUID(),
    claim_id: null,
    ring_item_id: randomUUID(),
    production_attempt_id: ATTEMPT,
    status: 'COMPLETED',
    completed_at: new Date('2026-12-05T00:00:00Z'),
    created_at: new Date('2026-12-01T00:00:00Z'),
    production_attempts: {
      attempt_no: 1,
      attempt_type: 'ORIGINAL',
      parent_attempt_id: null,
    },
    production_packages: {
      ring_item_version_id: randomUUID(),
      laser_svg_asset_key: 'production/laser.svg',
      placement_snapshot_json: { sourceType: 'FINGERPRINT' },
    },
    work_order_assignments: [{ id: randomUUID(), ...assignment }],
    work_order_steps: [
      {
        id: randomUUID(),
        step_code: 'CASTING',
        step_name: 'Casting',
        sequence_no: 1,
        completed_at: new Date('2026-12-02T00:00:00Z'),
        result: 'SUCCESS',
        note: null,
      },
      {
        id: randomUUID(),
        step_code: 'POLISH',
        step_name: 'Polish',
        sequence_no: 2,
        completed_at: new Date('2026-12-04T00:00:00Z'),
        result: 'SUCCESS',
        note: null,
      },
    ],
  };
}

function setup(row: ReturnType<typeof historyRow> | null) {
  const followUp = {
    id: randomUUID(),
    work_order_no: '',
    claim_id: null,
    production_attempt_id: ATTEMPT,
    created_at: new Date('2026-12-06T00:00:00Z'),
    production_attempts: { attempt_no: 1, attempt_type: 'ORIGINAL' },
  };
  const qcId = randomUUID();
  followUp.work_order_no = `WO-RW-${qcId}`;
  const prisma = {
    work_orders: {
      findFirst: jest.fn().mockResolvedValue(row),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([followUp]),
    },
    qc_results: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: randomUUID(),
          work_order_id: randomUUID(),
          production_attempt_id: ATTEMPT,
          qc_type: 'FINAL',
          result: 'FAIL',
          disposition: 'REWORK',
          inspected_at: new Date('2026-11-20T00:00:00Z'),
        },
        {
          id: qcId,
          work_order_id: WORK,
          production_attempt_id: ATTEMPT,
          qc_type: 'FINAL',
          result: 'FAIL',
          disposition: 'REWORK',
          inspected_at: new Date('2026-12-05T12:00:00Z'),
        },
      ]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    production_exceptions: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    work_order_assignments: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  return {
    prisma,
    followUp,
    repository: new PrismaJewelerWorkReadsRepository(
      prisma as unknown as LegacyPrismaService,
    ),
  };
}

describe('PrismaJewelerWorkReadsRepository history (J-03)', () => {
  it('shows the own steps, the QC round of this Work Order and its follow-up while the jeweler holds it', async () => {
    const { repository, followUp } = setup(
      historyRow({
        status: 'ACTIVE',
        assigned_at: new Date('2026-12-01T00:00:00Z'),
        unassigned_at: null,
      }),
    );
    const detail = await repository.getHistory(WORK, ME, SINCE);
    expect(detail.workOrder).toMatchObject({
      assignmentStatus: 'ACTIVE',
      status: 'COMPLETED',
      stepsCompletedByMe: 2,
      // J-BE-06: package facts and the latest visible QC of this Work Order.
      personalizationPackage: 'FINGERPRINT',
      qcSummary: {
        round: 2,
        result: 'FAIL',
        disposition: 'REWORK',
        qcType: 'FINAL',
      },
    });
    expect(detail.steps).toHaveLength(2);
    expect(detail.qcRounds).toEqual([
      expect.objectContaining({ round: 2, result: 'FAIL' }),
    ]);
    expect(detail.lineage).toEqual([
      expect.objectContaining({
        workOrderId: followUp.id,
        relation: 'FOLLOW_UP',
        workType: 'REWORK',
        assignedToMe: false,
      }),
    ]);
  });

  it('hides the live status and everything after the jeweler was unassigned', async () => {
    const { repository } = setup(
      historyRow({
        status: 'ENDED',
        assigned_at: new Date('2026-12-01T00:00:00Z'),
        unassigned_at: new Date('2026-12-03T00:00:00Z'),
      }),
    );
    const detail = await repository.getHistory(WORK, ME, SINCE);
    expect(detail.workOrder.assignmentStatus).toBe('ENDED');
    expect(detail.workOrder).not.toHaveProperty('status');
    expect(detail.workOrder).not.toHaveProperty('completedAt');
    expect(detail.workOrder.stepsCompletedByMe).toBe(1);
    // J-BE-06: the QC inspected after the assignment ended is not summarised either.
    expect(detail.workOrder).not.toHaveProperty('qcSummary');
    expect(detail.steps.map((step) => step.code)).toEqual(['CASTING']);
    expect(detail.qcRounds).toEqual([]);
    expect(detail.lineage).toEqual([]);
  });

  it('answers 404 outside the jeweler history window', async () => {
    const { repository, prisma } = setup(null);
    await expect(repository.getHistory(WORK, ME, SINCE)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    const where = (
      prisma.work_orders.findFirst.mock.calls[0] as [
        { where: { AND: unknown[] } },
      ]
    )[0].where;
    expect(JSON.stringify(where)).toContain(ME);
    expect(JSON.stringify(where)).toContain(SINCE.toISOString());
  });
});

describe('PrismaJewelerWorkReadsRepository material scope (J-01)', () => {
  it('plans from every step of the attempt and keeps only material shortage reports', async () => {
    const allocationId = randomUUID();
    const stepId = randomUUID();
    const prisma = {
      work_orders: {
        findFirst: jest.fn().mockResolvedValue({
          id: WORK,
          order_id: randomUUID(),
          ring_item_id: randomUUID(),
          production_attempt_id: ATTEMPT,
          production_exceptions: [
            {
              id: randomUUID(),
              work_order_step_id: stepId,
              exception_type: 'MATERIAL_SHORTAGE',
              reason: 'Blank cracked',
              status: 'RESOLVED',
              resolution_note: 'Allocated a new blank',
              resolved_at: new Date('2026-12-02T00:00:00Z'),
              created_at: new Date('2026-12-01T00:00:00Z'),
            },
            {
              id: randomUUID(),
              work_order_step_id: stepId,
              exception_type: 'TOLERANCE_FAIL',
              reason: 'Off size',
              status: 'RESOLVED',
              resolution_note: null,
              resolved_at: null,
              created_at: new Date('2026-12-01T00:00:00Z'),
            },
          ],
        }),
      },
      work_order_steps: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: stepId,
            step_code: 'CASTING',
            step_snapshot_json: {
              materials: [{ allocationId, kind: 'RING_BLANK', quantity: 1 }],
            },
          },
          {
            id: randomUUID(),
            step_code: 'REWORK',
            step_snapshot_json: { materials: [] },
          },
        ]),
      },
    };
    const repository = new PrismaJewelerWorkReadsRepository(
      prisma as unknown as LegacyPrismaService,
    );
    const scope = await repository.findMaterialScope(WORK, ME);
    expect(scope.planned).toEqual([
      {
        allocationId,
        kind: 'RING_BLANK',
        quantity: 1,
        stepId,
        stepCode: 'CASTING',
      },
    ]);
    expect(scope.shortageReports).toEqual([
      expect.objectContaining({
        exceptionType: 'MATERIAL_SHORTAGE',
        status: 'RESOLVED',
        resolution: 'Allocated a new blank',
        canContinue: true,
      }),
    ]);
    expect(prisma.work_order_steps.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { work_orders: { production_attempt_id: ATTEMPT } },
      }),
    );
  });

  it('answers 404 for a Work Order without the jeweler ACTIVE assignment', async () => {
    const repository = new PrismaJewelerWorkReadsRepository({
      work_orders: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as LegacyPrismaService);
    await expect(repository.findMaterialScope(WORK, ME)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
