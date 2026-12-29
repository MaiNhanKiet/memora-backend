import { setImmediate as nextTurn } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  DELIVERY_REASONS,
  DELIVERY_REQUEST_LIMITS,
  DELIVERY_REQUEST_REASONS,
  type SameDayCause,
  type SameDayDecideRequest,
  type SameDayDecision,
  type SameDayPlan,
  type SameDayPlanRequest,
  type SameDayTrip,
} from '@app/contracts';
import { DeliveryNotices } from '../../../shared/deliveries/delivery-notices';
import { sameDayDecision } from '../../../shared/deliveries/same-day';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { Refusal } from '../../../shared/refusal';
import {
  DrivingTimes,
  type KnownRoads,
} from '../../../shared/roads/driving-times';
import { vietnamDate } from '../../../shared/vietnam-day';
import { readText } from '../../delivery-requests/application/request-input';
import { RequestNotices } from '../../delivery-requests/application/request-notices';
import { RequestViews } from '../../delivery-requests/application/request-views';
import { refused, requireId } from '../../shared/application/fulfillment-input';
import type { DayPlan } from '../../shared/domain/plan-day';
import {
  backBy,
  leavesAt,
  minutesLater,
  shiftsToCome,
} from '../../shared/domain/trip-times';
import { shippersOn } from '../../shared/domain/work-schedule';
import type { BookedStop } from '../../shared/infrastructure/delivery-stops';
import { TripNotices } from '../../trip-planning/application/trip-notices';
import { chooseRequests, type ChosenRequests } from '../domain/choose-requests';
import { planWith, todayOf, type Today } from '../domain/today-plan';
import { answerSameDay } from './same-day-refusals';
import {
  SAME_DAY_REPOSITORY,
  type AskedStop,
  type Decided,
  type SameDayRepository,
  type StoredToday,
} from './same-day.repository';

/** Bookings can change while OSRM is asked: then everything is looked at again. */
const TRIES = 3;
/** For one set of requests out of many. What fits with these fits as well when it is approved. */
const TRIAL_ROUNDS = 400;

const { CHANGED, DATA_INVALID, NOT_FITTING } = DELIVERY_REQUEST_REASONS;

/** The requests for this very day, all of them together (FUL-15). The Gateway has checked `delivery.manage`. */
@Injectable()
export class SameDayUseCases {
  constructor(
    @Inject(SAME_DAY_REPOSITORY) private readonly requests: SameDayRepository,
    private readonly settings: PlatformSettings,
    private readonly staff: StaffDirectory,
    private readonly drivingTimes: DrivingTimes,
    private readonly views: RequestViews,
    private readonly notices: RequestNotices,
    private readonly tripNotices: TripNotices,
    private readonly deliveryNotices: DeliveryNotices,
  ) {}

  /** Which of them fit, and the trips as they would be. Changes nothing. */
  async plan(
    { actor }: SameDayPlanRequest,
    now = new Date(),
  ): Promise<SameDayPlan> {
    requireUserActor(parseVerifiedActor(actor));
    return answerSameDay(async () => {
      const date = vietnamDate(now);
      const { shipperUserIds, stopMinutes, sameDayCutoffTime } =
        await this.basis();
      const stored = await this.requests.read(date, shipperUserIds, now);
      const roads = await this.roadsOf(stored);
      const today = todayWith(stored, now, {
        shipperUserIds,
        stopMinutes,
        roads,
      });
      const stops = stopsOf(stored);
      const choice = await choose(today, stops);
      const views = await this.views.show(stored.asked.map(({ item }) => item));
      const { from, until } = sameDayDecision(date, sameDayCutoffTime);
      return {
        date,
        decideFrom: from.toISOString(),
        decideUntil: until.toISOString(),
        requests: stored.asked.map(({ stop }, index) => {
          const cause = causeOf(stop, choice, today);
          return { request: views[index], fits: !cause, cause };
        }),
        trips: tripsOf(date, planWith(today, choice.chosen) ?? { routes: [] }),
      };
    });
  }

  /** Those in `approve` come this afternoon, the others keep the day they had. */
  async decide(
    { actor, approve = [], replyNote }: SameDayDecideRequest,
    clock = () => new Date(),
  ): Promise<SameDayDecision> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    const note = readText('replyNote', replyNote);
    const { DECIDED } = DELIVERY_REQUEST_LIMITS;
    if (approve.length > DECIDED) {
      throw refused('approve', `tối đa ${DECIDED} yêu cầu`, DATA_INVALID);
    }
    return answerSameDay(async () => {
      const ids = [...new Set(approve.map((id) => requireId(id, CHANGED)))];
      const { shipperUserIds, stopMinutes, sameDayCutoffTime } =
        await this.basis();
      for (let tries = 0; tries < TRIES; tries += 1) {
        const now = clock();
        const date = vietnamDate(now);
        const stored = await this.requests.read(date, shipperUserIds, now);
        const roads = await this.roadsOf(stored);
        const decided = await this.requests.decide({
          approve: ids,
          replyNote: note,
          sameDayCutoffTime,
          shipperUserIds,
          stopMinutes,
          roads,
          actorUserId,
          clock,
        });
        if (decided === 'NOT_FITTING') {
          const basis = { shipperUserIds, stopMinutes, roads };
          await requireFitting(stored, ids, todayWith(stored, now, basis));
        } else if (decided !== 'CHANGED') {
          this.tell(decided);
          return { requests: await this.views.show(decided.items) };
        }
      }
      throw new Refusal(DELIVERY_REASONS.TRY_AGAIN);
    });
  }

  private tell({ items, newIds, shortenedTrips, untold }: Decided): void {
    for (const { order, view } of items) {
      const { request } = view;
      if (!newIds.has(request.requestId)) continue;
      if (request.status === 'CONFIRMED') {
        this.notices.sameDayApproved(order, request);
      } else this.notices.declined(order, request);
    }
    for (const trip of shortenedTrips) this.deliveryNotices.tripShortened(trip);
    if (untold) this.tripNotices.withoutTrip(untold);
  }

  private async basis() {
    const [shipperUserIds, stopMinutes, sameDayCutoffTime] = await Promise.all([
      this.staff.activeUserIds('DELIVERY_STAFF'),
      this.settings.get('delivery_stop_minutes'),
      this.settings.get('delivery_same_day_cutoff_time'),
    ]);
    return { shipperUserIds, stopMinutes, sameDayCutoffTime };
  }

  private roadsOf(stored: StoredToday): Promise<KnownRoads> {
    const stops = [...stored.stops, ...stopsOf(stored)];
    return this.drivingTimes.within([stops.map(({ point }) => point)]);
  }
}

function stopsOf({ asked }: StoredToday): AskedStop[] {
  return asked.flatMap(({ stop }) => (stop ? [stop] : []));
}

function todayWith(
  { stops, onTrip, schedules }: StoredToday,
  now: Date,
  basis: Omit<Today<BookedStop>['basis'], 'schedules'>,
): Today<BookedStop> {
  const date = vietnamDate(now);
  return todayOf(stops, onTrip, {
    date,
    toCome: shiftsToCome(date, now),
    basis: { ...basis, schedules },
  });
}

function choose(
  today: Today<BookedStop>,
  asked: readonly AskedStop[],
): Promise<ChosenRequests<AskedStop>> {
  return chooseRequests(asked, async (stops) => {
    // A full afternoon takes a while to plan; other requests go in between.
    await nextTurn();
    const plan = planWith(today, stops, TRIAL_ROUNDS);
    return plan?.routes.reduce((sum, { minutes }) => sum + minutes, 0);
  });
}

function causeOf(
  stop: AskedStop | undefined,
  { chosen, alone }: ChosenRequests<AskedStop>,
  { date, toCome, basis }: Today<BookedStop>,
): SameDayCause | undefined {
  if (!stop) return 'NOT_POSSIBLE';
  if (chosen.includes(stop)) return undefined;
  const { AFTERNOON } = shippersOn(basis.schedules, basis.shipperUserIds, date);
  if (!AFTERNOON || !toCome.includes('AFTERNOON')) return 'NO_SHIPPER';
  return alone.has(stop) ? 'OTHERS_FIRST' : 'NO_ROOM';
}

/** Says which of the approved ones have no room. Nothing when they do: the day changed meanwhile. */
async function requireFitting(
  { asked }: StoredToday,
  approve: readonly string[],
  today: Today<BookedStop>,
): Promise<void> {
  const approved = asked.filter(({ item }) =>
    approve.includes(item.view.request.requestId),
  );
  const stops = approved.flatMap(({ stop }) => (stop ? [stop] : []));
  const { chosen } = await choose(today, stops);
  const left = approved.filter(({ stop }) => !stop || !chosen.includes(stop));
  if (!left.length) return;
  throw new Refusal(
    NOT_FITTING,
    left.map(({ item: { view }, stop }) => ({
      code: NOT_FITTING,
      message: stop
        ? `Đơn ${view.orderCode} không xếp vào chiều nay được.`
        : `Đơn ${view.orderCode} không còn giao trong hôm nay được.`,
      field: view.orderCode,
    })),
  );
}

function tripsOf(
  date: string,
  { routes }: Pick<DayPlan<BookedStop | AskedStop>, 'routes'>,
): SameDayTrip[] {
  return routes.map(({ shift, minutes, stops }) => {
    const start = leavesAt(date, shift);
    return {
      shift,
      minutes,
      startsAt: start.toISOString(),
      backBy: backBy(date, shift).toISOString(),
      stops: stops.map(({ stop, arrivesAfterMinutes }) => ({
        orderId: stop.orderId,
        orderCode: stop.orderCode,
        address: stop.address,
        requestId: 'requestId' in stop ? stop.requestId : undefined,
        estimatedAt: minutesLater(start, arrivesAfterMinutes).toISOString(),
      })),
    };
  });
}
