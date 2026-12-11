import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  PrismaWorkOrderRepository,
  REMAKE_NUMBER_PREFIX,
  REWORK_NUMBER_PREFIX,
} from './prisma-work-order.repository';

const QC = '33333333-3333-4333-8333-333333333333';
const WORK = '44444444-4444-4444-8444-444444444444';

type Private = {
  correctiveContext(work: unknown): Promise<unknown>;
  workSummary(
    work: unknown,
    base: unknown,
    pendingStepIds: string[],
    qcRows: unknown[],
    withQcDetail: boolean,
  ): Record<string, unknown>;
};

function repository(qc: unknown = null) {
  const prisma = {
    qc_results: { findUnique: jest.fn().mockResolvedValue(qc) },
  };
  return new PrismaWorkOrderRepository(
    prisma as unknown as PrismaService,
  ) as unknown as Private;
}

const failedQc = {
  result: 'FAIL',
  inspected_at: new Date('2026-12-10T08:00:00.000Z'),
  notes: 'Bề mặt còn vết xước',
  checklist_json: { design: true, finishing: false, size: true },
};

describe('J-BE-02 corrective context', () => {
  it('a REWORK carries the failed QC and the Manager instruction', async () => {
    const context = await repository(failedQc).correctiveContext({
      work_order_no: REWORK_NUMBER_PREFIX + QC,
      production_attempts: { reason: null },
      work_order_steps: [
        {
          step_name: 'Đánh bóng',
          step_snapshot_json: {
            rework: {
              sourceStepId: 's1',
              reason: 'Xước bề mặt',
              evidenceNote: 'Đánh bóng lại mặt trong',
            },
          },
        },
      ],
    });
    expect(context).toEqual({
      kind: 'REWORK',
      sourceQcResultId: QC,
      sourceResult: 'FAIL',
      sourceInspectedAt: '2026-12-10T08:00:00.000Z',
      sourceNotes: 'Bề mặt còn vết xước',
      sourceFailedCriteria: ['finishing'],
      reason: 'Xước bề mặt',
      evidenceNote: 'Đánh bóng lại mặt trong',
      reworkStepName: 'Đánh bóng',
    });
  });

  it('a REMAKE carries the remake reason; a sales Work Order has none', async () => {
    await expect(
      repository(failedQc).correctiveContext({
        work_order_no: REMAKE_NUMBER_PREFIX + QC,
        production_attempts: { reason: 'Sai size' },
        work_order_steps: [],
      }),
    ).resolves.toMatchObject({ kind: 'REMAKE', reason: 'Sai size' });
    await expect(
      repository().correctiveContext({
        work_order_no: 'WO-0001',
        production_attempts: {},
        work_order_steps: [],
      }),
    ).resolves.toBeUndefined();
  });
});

describe('J-BE-01 work summary', () => {
  const work = {
    id: WORK,
    status: 'COMPLETED',
    completed_at: new Date('2026-12-10T07:00:00.000Z'),
    production_attempt_id: 'a1',
    production_attempts: { attempt_no: 1, status: 'AWAITING_QC' },
  };
  const qcRow = {
    id: QC,
    work_order_id: WORK,
    production_attempt_id: 'a1',
    result: 'FAIL',
    inspected_at: new Date('2026-12-10T08:00:00.000Z'),
    disposition: null,
    notes: 'Bề mặt còn vết xước',
    checklist_json: { finishing: false },
  };

  it('a FAIL without decision waits for the Manager; notes only in the detail', () => {
    const list = repository().workSummary(work, {}, [], [qcRow], false);
    expect(list).toMatchObject({
      workState: 'QC_FAILED_AWAITING_DECISION',
      pendingIncidentCount: 0,
      qcRound: { round: 1, result: 'FAIL' },
    });
    expect(list.qcRound).not.toHaveProperty('notes');
    const detail = repository().workSummary(work, {}, [], [qcRow], true);
    expect(detail.qcRound).toMatchObject({
      notes: 'Bề mặt còn vết xước',
      failedCriteria: ['finishing'],
    });
  });

  it('an incident on the current step blocks it', () => {
    const summary = repository().workSummary(
      { ...work, status: 'IN_PROGRESS', completed_at: null },
      { startedAt: 't', currentStep: { stepId: 's2', status: 'PENDING' } },
      ['s2'],
      [],
      false,
    );
    expect(summary).toMatchObject({
      workState: 'BLOCKED',
      pendingIncidentCount: 1,
      currentStep: { stepId: 's2', blockedByIncident: true },
    });
  });
});
