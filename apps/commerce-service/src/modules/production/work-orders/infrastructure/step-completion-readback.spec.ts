import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaWorkOrderRepository } from './prisma-work-order.repository';

type PendingCompletion = {
  completionPending?: true;
  pendingCompletionNote?: string;
  canResumePendingCompletion?: boolean;
};

interface StepRow {
  id: string;
  status: string;
  step_data_json: unknown;
  step_snapshot_json?: unknown;
}

const SNAPSHOT = {
  materials: [{ allocationId: 'a1', kind: 'RING_BLANK', quantity: 1 }],
};

const JEWELER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function readback(
  step: StepRow,
  managed = false,
  assignedJeweler = JEWELER,
  workStatus = 'IN_PROGRESS',
): PendingCompletion {
  const repository = new PrismaWorkOrderRepository({} as LegacyPrismaService);
  const work = {
    status: workStatus,
    work_order_steps: [{ step_snapshot_json: SNAPSHOT, ...step }],
    work_order_assignments: [{ jeweler_user_id: assignedJeweler }],
  };
  return (
    repository as unknown as {
      pendingCompletion(
        work: unknown,
        stepId: string,
        managed: boolean,
      ): PendingCompletion;
    }
  ).pendingCompletion(work, step.id, managed);
}

const intent = (jewelerId: string, note: string | null) => ({
  materialCompletion: {
    jewelerId,
    note,
    allocationIds: ['a1'],
    retried: false,
  },
});

describe('material step completion readback (completionPending)', () => {
  it('flags a started, unfinished completion and returns the note to its jeweler', () => {
    expect(
      readback({
        id: 's1',
        status: 'PENDING',
        step_data_json: intent(JEWELER, 'polished'),
      }),
    ).toEqual({
      completionPending: true,
      pendingCompletionNote: 'polished',
      canResumePendingCompletion: true,
    });
  });

  it('hides the note from another jeweler and from the manager view', () => {
    const step = {
      id: 's1',
      status: 'PENDING',
      step_data_json: intent(OTHER, 'polished'),
    };
    expect(readback(step)).toEqual({
      completionPending: true,
      canResumePendingCompletion: false,
    });
    expect(
      readback({ ...step, step_data_json: intent(JEWELER, 'x') }, true),
    ).toEqual({ completionPending: true });
  });

  it('omits the note when the completion had none but lets its jeweler resume it (J-BE-09)', () => {
    expect(
      readback({
        id: 's1',
        status: 'PENDING',
        step_data_json: intent(JEWELER, null),
      }),
    ).toEqual({ completionPending: true, canResumePendingCompletion: true });
  });

  it('does not let the jeweler resume when the Work Order is not IN_PROGRESS or the plan changed', () => {
    const step = {
      id: 's1',
      status: 'PENDING',
      step_data_json: intent(JEWELER, null),
    };
    expect(readback(step, false, JEWELER, 'ASSIGNED')).toEqual({
      completionPending: true,
      canResumePendingCompletion: false,
    });
    expect(
      readback({
        ...step,
        step_snapshot_json: {
          materials: [{ allocationId: 'a2', kind: 'RING_BLANK', quantity: 1 }],
        },
      }),
    ).toEqual({ completionPending: true, canResumePendingCompletion: false });
    expect(readback({ ...step, step_snapshot_json: {} })).toEqual({
      completionPending: true,
      canResumePendingCompletion: false,
    });
  });

  it('is empty for a completed step or a step without a started completion', () => {
    expect(
      readback({
        id: 's1',
        status: 'COMPLETED',
        step_data_json: intent(JEWELER, 'n'),
      }),
    ).toEqual({});
    expect(
      readback({ id: 's1', status: 'PENDING', step_data_json: {} }),
    ).toEqual({});
  });
});
