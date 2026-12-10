import { PrismaClaimAccessRepository } from './prisma-claim-access.repository';

const CLAIM_ID = '3f6c2f0e-5a4b-4c1d-9a8e-1b2c3d4e5f60';
const RING_ID = '8b1d7c52-0f3a-4e6b-b7a9-5c4d3e2f1a00';

function repository(counts: { closed: number; open: number }) {
  const handoff = new Date('2026-12-02T00:00:00Z');
  const claim = {
    order_id: 'o',
    ring_item_id: RING_ID,
    status: 'RESOLUTION_IN_PROGRESS',
    closed_at: null,
    claim_events: [{ occurred_at: new Date('2026-12-01T00:00:00Z') }],
    chain_of_custody_events: [
      {
        id: 'receipt',
        ring_item_id: RING_ID,
        handoff_at: handoff,
        condition_note: 'ok',
      },
    ],
  };
  const count = jest.fn(({ where }: { where: { status: unknown } }) =>
    Promise.resolve(where.status === 'CLOSED' ? counts.closed : counts.open),
  );
  const prisma = {
    claims: { findFirst: jest.fn().mockResolvedValue(claim), count },
  };
  return {
    target: new PrismaClaimAccessRepository(prisma as never),
    count,
  };
}

describe('C3 return receipt reports plan use', () => {
  it('reports no used or reserved plan use', async () => {
    const { target } = repository({ closed: 0, open: 0 });
    await expect(target.findReturnReceipt(CLAIM_ID)).resolves.toMatchObject({
      eligible: true,
      maintenancePlanUsed: false,
      maintenancePlanReserved: false,
    });
  });

  it('reports a plan use consumed by a closed claim', async () => {
    const { target } = repository({ closed: 1, open: 0 });
    await expect(target.findReturnReceipt(CLAIM_ID)).resolves.toMatchObject({
      maintenancePlanUsed: true,
      maintenancePlanReserved: false,
    });
  });

  it('reports a plan use held by another open claim, never by the return claim itself', async () => {
    const { target, count } = repository({ closed: 0, open: 1 });
    await expect(target.findReturnReceipt(CLAIM_ID)).resolves.toMatchObject({
      maintenancePlanUsed: false,
      maintenancePlanReserved: true,
    });
    const open = count.mock.calls
      .map(([arg]) => arg.where as Record<string, unknown>)
      .find((where) => where.status !== 'CLOSED');
    expect(open).toMatchObject({
      id: { not: CLAIM_ID },
      status: { notIn: ['CLOSED', 'REJECTED', 'CANCELLED'] },
      maintenance_plan_id: { not: null },
    });
  });
});
