import { Injectable } from '@nestjs/common';
import { CLAIM_REASONS, type ClaimStartBlock } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  CLAIM_ACTION,
  lockClaim,
  recordClaim,
} from '../../../shared/claims/claim-log';
import {
  CLOSING_TIME,
  dueAfter,
  workingDayAfter,
} from '../../../shared/claims/working-days';
import {
  momentOn,
  toDateColumn,
} from '../../../shared/deliveries/delivery-days';
import { lockOrder } from '../../../shared/orders/lock-order';
import { readableCode } from '../../../shared/readable-code';
import { Refusal } from '../../../shared/refusal';
import {
  OPEN_WORK,
  type EndedWork,
} from '../../../shared/ring-production/end-production';
import {
  holdStones,
  lockStock,
  releaseRings,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import {
  describePart,
  issuedForWork,
  issuedOfRings,
  partsForWork,
  undecidedParts,
} from '../../../shared/stock-levels/issued-parts';
import {
  keepScrapped,
  releaseHeld,
  returnIssued,
  scrapIssued,
} from '../../../shared/stock-levels/move-stock';
import { PART_NAMES, partName } from '../../../shared/stock-levels/part-name';
import { partsOfRingAreThere } from '../../../shared/ring-readiness/ring-readiness';
import type { V3Client } from '../../../shared/v3-client';
import { vietnamDate } from '../../../shared/vietnam-day';
import { withNewCode } from '../../../shared/with-new-code';
import { daysOf } from '../../claims-shared/domain/claim-change';
import {
  isReadyToStart,
  requireStep,
  waitsOf,
} from '../../claims-shared/domain/claim-steps';
import {
  lastOf,
  type StoredClaim,
} from '../../claims-shared/domain/stored-claim';
import { readClaim } from '../../claims-shared/infrastructure/claim-rows';
import {
  missingStones,
  takeOutStones,
} from '../../claims-shared/infrastructure/repair-stones';
import {
  hashOf,
  isSentAgain,
} from '../../claims-shared/infrastructure/sent-again';
import type {
  Repairs,
  StartedRepair,
  StoppedRepair,
  StopRepair,
  Workshop,
} from '../application/repairs.port';
import {
  exchangeInstructions,
  instructionsFor,
  stonesOf,
} from '../domain/work-instructions';

type Transaction = Prisma.TransactionClient;
interface RingOfClaim {
  readonly orderId: string;
  readonly itemNo: number;
}

/** The locks, always in this order: the order of the ring, the claim, its work order, the stock. */
@Injectable()
export class PrismaRepairs implements Repairs {
  constructor(private readonly prisma: PrismaService) {}

  /** `isReadyToStart` in SQL. */
  async findReady(): Promise<string[]> {
    const rows = await this.prisma.claims.findMany({
      where: {
        status: 'UNDER_REVIEW',
        accepted_at: { not: null },
        due_at: null,
        resolution: { in: ['REPAIR', 'EXCHANGE'] },
      },
      select: { id: true },
      orderBy: [{ accepted_at: 'asc' }, { id: 'asc' }],
    });
    return rows.map(({ id }) => id);
  }

  async start(
    claimId: string,
    workshop: Workshop,
    clock: () => Date,
  ): Promise<StartedRepair | undefined> {
    const ring = await this.ringOf(claimId);
    return withNewCode(() =>
      this.prisma.$transaction(async (tx) => {
        const claim = await lockAll(tx, claimId, ring);
        const isExchange = claim.resolution === 'EXCHANGE';
        if (
          !isReadyToStart(claim) ||
          !(isExchange || claim.resolution === 'REPAIR')
        ) {
          return undefined;
        }
        await lockStock(tx);
        const now = clock();
        const block = isExchange
          ? await exchangeBlock(tx, claim.ring.id)
          : undefined;
        if (block) return waitFor(tx, claim, block, now);
        const jeweler = await chooseJeweler(tx, workshop);
        if (!jeweler) return waitFor(tx, claim, 'NO_JEWELER', now);
        const places = await readPlaces(tx, claim);
        const areHeld = await holdStones(
          tx,
          places.map(({ componentId, gemstoneId, quantity }) => ({
            componentId,
            skuId: gemstoneId,
            quantity,
          })),
          now,
        );
        if (!areHeld) return waitFor(tx, claim, 'STONE_MISSING', now);
        const takenOut = await takeOutStones(tx, places, now);
        const work = await createWork(tx, claim, {
          jeweler,
          ring,
          holidays: workshop.holidays,
          instructions: isExchange
            ? exchangeInstructions(claim)
            : instructionsFor(
                claim,
                (componentId) =>
                  places.find((place) => place.componentId === componentId)
                    ?.name ?? '',
              ),
          stones: places.map(({ name, quantity }) => `${quantity} × ${name}`),
          takenOut,
          now,
        });
        return { work, at: now };
      }),
    );
  }

  async stop({
    claimId,
    actorUserId,
    reason,
    issuedParts,
    days,
    clock,
  }: StopRepair): Promise<StoppedRepair> {
    const ring = await this.ringOf(claimId);
    const request = ['STOP_REPAIR', reason, issuedParts];
    return this.prisma.$transaction(async (tx) => {
      const claim = await lockAll(tx, claimId, ring);
      if (isSentAgain(claim, request)) return { claim, shortOrders: [] };
      requireStep('STOP_REPAIR', claim);
      await lockStock(tx);
      const now = clock();
      const work = await tx.work_orders.findUniqueOrThrow({
        where: { id: claim.work?.id },
      });
      // Of an exchanged ring every part is of the new one, also what was held before this work order.
      const isExchange = claim.resolution === 'EXCHANGE';
      const ofRing = { id: claim.ring.id };
      const issued = isExchange
        ? await issuedOfRings(tx, ofRing)
        : await issuedForWork(tx, work);
      const undecided = undecidedParts(issued, issuedParts);
      if (undecided.length > 0) {
        throw new Refusal(CLAIM_REASONS.PARTS_NOT_DECIDED, undecided);
      }
      const decidedAs = (action: 'RETURN' | 'SCRAP') =>
        issued.filter(({ id }) =>
          issuedParts.some(
            (item) => item.allocationId === id && item.action === action,
          ),
        );
      const returned = decidedAs('RETURN');
      const scrapped = decidedAs('SCRAP');
      await returnIssued(tx, returned, { actorUserId, reason, now });
      await scrapIssued(tx, scrapped, now);
      if (isExchange) {
        await releaseRings(tx, ofRing, now);
        // Made for this ring and in work already. One that is not given out yet waits for the next plan.
        await tx.custom_blank_orders.updateMany({
          where: {
            status: 'ISSUED',
            ring_item_components: { ring_item_id: claim.ring.id },
          },
          data: { status: 'SCRAPPED', reason, updated_at: now },
        });
      } else {
        await releaseHeld(
          tx,
          await tx.stock_allocations.findMany({
            where: { status: 'RESERVED', ...partsForWork(work) },
          }),
          now,
        );
      }
      // Until the Jeweler starts, the old stones are still in the ring.
      if (work.status === 'ASSIGNED' && !isExchange) {
        const started = lastOf(claim, CLAIM_ACTION.WORK_STARTED);
        await keepScrapped(
          tx,
          (started?.changes.taken_out ?? []) as string[],
          now,
        );
      }
      await tx.work_orders.update({
        where: { id: work.id },
        data: { status: 'CANCELLED', issue_note: null, updated_at: now },
      });
      await tx.claim_services.deleteMany({ where: { claim_id: claimId } });
      await tx.claims.update({
        where: { id: claimId },
        data: {
          status: 'UNDER_REVIEW',
          resolution: null,
          resolution_note: null,
          amount_vnd: 0n,
          accepted_at: null,
          work_order_id: null,
          due_at: dueAfter(now, days.inspection, days.holidays),
          updated_at: now,
        },
      });
      const facts = {
        work_order: work.work_order_code,
        reason,
        parts_returned: returned.map(describePart),
        parts_scrapped: scrapped.map(describePart),
        // The old ring is scrap, so it misses nothing.
        ...(!isExchange && {
          stones_missing: await readMissing(tx, claim.ring.id),
        }),
      };
      await recordClaim(
        tx,
        claimId,
        [
          {
            action: CLAIM_ACTION.WORK_STOPPED,
            facts: {
              ...facts,
              status: [claim.status, 'UNDER_REVIEW'],
              request: hashOf(request),
            },
          },
        ],
        { actorUserId, now },
      );
      await recordAudit(tx, {
        actorUserId,
        action: 'ORDER_WORK_STOPPED',
        entityType: 'orders',
        entityId: ring.orderId,
        changes: { item_no: ring.itemNo, claim: claim.code, ...facts },
      });
      return {
        claim: (await readClaim(tx, { id: claimId })) ?? claim,
        work: {
          workOrderId: work.id,
          workOrderCode: work.work_order_code,
          jewelerUserId: work.jeweler_user_id,
        },
        shortOrders: await serveWaitingRings(tx, now),
      };
    });
  }

  /** The ring of a claim and its order never change, so they are read before the locks. */
  private async ringOf(claimId: string): Promise<RingOfClaim> {
    const claim = await this.prisma.claims.findUnique({
      where: { id: claimId },
      select: { ring_items: { select: { order_id: true, item_no: true } } },
    });
    if (!claim) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
    const { order_id, item_no } = claim.ring_items;
    return { orderId: order_id, itemNo: item_no };
  }
}

/** The parts were held when the exchange was agreed, or when they arrived. */
async function exchangeBlock(
  tx: Transaction,
  ringItemId: string,
): Promise<ClaimStartBlock | undefined> {
  const { parts, workshopBlank } = await partsOfRingAreThere(tx, ringItemId);
  if (!parts) return 'PART_MISSING';
  return workshopBlank ? undefined : 'WORKSHOP_BLANK_NOT_READY';
}

async function lockAll(
  tx: Transaction,
  claimId: string,
  { orderId }: RingOfClaim,
): Promise<StoredClaim> {
  await lockOrder(tx, orderId);
  await lockClaim(tx, { id: claimId });
  const claim = await readClaim(tx, { id: claimId });
  if (!claim) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
  return claim;
}

/**
 * The one with the fewest open work orders, then the one whose last work is the longest ago. Nobody checks
 * their own work, so the only Manager gets a repair only when nobody else is there.
 */
async function chooseJeweler(
  tx: Transaction,
  { jewelerIds, managerIds }: Workshop,
): Promise<{ id: string; full_name: string } | undefined> {
  const onlyManager = managerIds.length === 1 ? managerIds[0] : null;
  const [chosen] = await tx.$queryRaw<{ id: string; full_name: string }[]>`
    SELECT u.id, u.full_name
    FROM iam.users u
    LEFT JOIN production.work_orders w ON w.jeweler_user_id = u.id
    WHERE u.id = ANY(${[...jewelerIds]}::uuid[])
    GROUP BY u.id, u.full_name
    ORDER BY u.id IS NOT DISTINCT FROM ${onlyManager}::uuid,
      count(w.id) FILTER (WHERE w.status = ANY(${[...OPEN_WORK]}::text[])),
      max(w.created_at) NULLS FIRST, u.id
    LIMIT 1`;
  return chosen;
}

interface StonePlace {
  readonly componentId: string;
  readonly gemstoneId: string;
  readonly quantity: number;
  /** `CZ tròn 5 mm (MAIN)` */
  readonly name: string;
}

async function readPlaces(
  tx: Transaction,
  claim: StoredClaim,
): Promise<StonePlace[]> {
  const wanted = stonesOf(claim);
  const rows = await tx.ring_item_components.findMany({
    where: { id: { in: wanted.map(({ componentId }) => componentId) } },
    include: PART_NAMES,
  });
  return wanted.map(({ componentId, quantity }) => {
    const row = rows.find(({ id }) => id === componentId);
    if (!row?.gemstone_id) {
      throw new Error('A repair takes a stone that is not in the ring');
    }
    return {
      componentId,
      gemstoneId: row.gemstone_id,
      quantity,
      name: placeOf(row),
    };
  });
}

function placeOf(
  row: Parameters<typeof partName>[0] & {
    readonly position_code: string | null;
  },
): string {
  return `${partName(row).name} (${row.position_code ?? ''})`;
}

/** What the ring lacks now, for the people who read why. */
async function readMissing(
  client: V3Client,
  ringItemId: string,
): Promise<string[]> {
  const places = await client.ring_item_components.findMany({
    where: { ring_item_id: ringItemId, component_type: 'GEMSTONE' },
    include: {
      ...PART_NAMES,
      stock_allocations: { select: { status: true, quantity: true } },
    },
    orderBy: { position_code: 'asc' },
  });
  return places.flatMap((place) => {
    const missing = missingStones(place);
    return missing > 0 ? [`${missing} × ${placeOf(place)}`] : [];
  });
}

async function createWork(
  tx: Transaction,
  claim: StoredClaim,
  {
    jeweler,
    ring,
    holidays,
    instructions,
    stones,
    takenOut,
    now,
  }: {
    readonly jeweler: { readonly id: string; readonly full_name: string };
    readonly ring: RingOfClaim;
    readonly holidays: readonly string[];
    readonly instructions: string;
    readonly stones: readonly string[];
    readonly takenOut: readonly string[];
    readonly now: Date;
  },
): Promise<EndedWork> {
  const dueDate = workingDayAfter(vietnamDate(now), daysOf(claim), holidays);
  const work = await tx.work_orders.create({
    data: {
      work_order_code: readableCode('WO-'),
      ring_item_id: claim.ring.id,
      work_type: 'WARRANTY',
      jeweler_user_id: jeweler.id,
      status: 'ASSIGNED',
      instructions,
      due_date: toDateColumn(dueDate),
      created_at: now,
      updated_at: now,
    },
  });
  await tx.claims.update({
    where: { id: claim.id },
    data: {
      status: 'IN_PROCESS',
      work_order_id: work.id,
      due_at: momentOn(dueDate, CLOSING_TIME),
      updated_at: now,
    },
  });
  const facts = {
    work_order: work.work_order_code,
    jeweler: [null, jeweler.full_name],
    due_date: [null, dueDate],
  };
  await recordClaim(
    tx,
    claim.id,
    [
      {
        action: CLAIM_ACTION.WORK_STARTED,
        facts: {
          ...facts,
          status: [claim.status, 'IN_PROCESS'],
          ...(stones.length > 0 && { stones: [...stones] }),
          ...(takenOut.length > 0 && { taken_out: [...takenOut] }),
        },
      },
    ],
    { now },
  );
  await recordAudit(tx, {
    action: 'ORDER_WORK_ASSIGNED',
    entityType: 'orders',
    entityId: ring.orderId,
    changes: { item_no: ring.itemNo, claim: claim.code, ...facts },
  });
  return {
    workOrderId: work.id,
    workOrderCode: work.work_order_code,
    jewelerUserId: work.jeweler_user_id,
  };
}

/** Written down when the reason changes, told when it is new. */
async function waitFor(
  tx: Transaction,
  claim: StoredClaim,
  waitsFor: ClaimStartBlock,
  now: Date,
): Promise<StartedRepair> {
  const waits = waitsOf(claim);
  if (waits.at(-1) !== waitsFor) {
    await recordClaim(
      tx,
      claim.id,
      [{ action: CLAIM_ACTION.WORK_WAITS, facts: { reason: waitsFor } }],
      { now },
    );
  }
  return { waitsFor, isNews: !waits.includes(waitsFor), code: claim.code };
}
