import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  SCHEDULE_REASONS,
  TRIP_LIMITS,
  TRIP_REASONS,
  TRIP_SHIFTS,
  TRIP_STATES,
  type DeliveryTripDetail,
  type TripCancelRequest,
  type TripListRequest,
  type TripListResponse,
  type TripReassignRequest,
  type TripRequest,
  type TripStopsSetRequest,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { Refusal } from '../../../shared/refusal';
import { DrivingTimes } from '../../../shared/roads/driving-times';
import { ArrivalNotices } from '../../shared/application/arrival-notices';
import {
  refused,
  requireDay,
  requireId,
  requireReason,
} from '../../shared/application/fulfillment-input';
import { TripNotices } from './trip-notices';
import { answerTrips } from './trip-refusals';
import { TripViews } from './trip-views';
import { TRIP_REPOSITORY, type TripRepository } from './trip.repository';

const { DATA_INVALID, NOT_FOUND, TRY_AGAIN } = TRIP_REASONS;
/** Trips can change while OSRM is asked: then everything is looked at again. */
const TRIES = 3;

interface TripWork {
  readonly tripId: string;
  readonly actorUserId: string;
  /** Active ones, asked before anything is locked or changed. */
  readonly shipperUserIds: readonly string[];
}

/** One trip at a time. The Gateway has checked `delivery.manage`; to read also `store.handover`. */
@Injectable()
export class TripsUseCases {
  constructor(
    @Inject(TRIP_REPOSITORY) private readonly trips: TripRepository,
    private readonly settings: PlatformSettings,
    private readonly staff: StaffDirectory,
    private readonly drivingTimes: DrivingTimes,
    private readonly views: TripViews,
    private readonly notices: TripNotices,
    private readonly arrivals: ArrivalNotices,
  ) {}

  async list(
    { actor, date, shift, status }: TripListRequest,
    now = new Date(),
  ): Promise<TripListResponse> {
    requireUserActor(parseVerifiedActor(actor));
    const day = requireDay('date', date, DATA_INVALID);
    if (shift && !TRIP_SHIFTS.includes(shift)) {
      const shifts = TRIP_SHIFTS.join(', ');
      throw refused('shift', `phải là ${shifts}`, DATA_INVALID);
    }
    if (status && !TRIP_STATES.includes(status)) {
      const states = TRIP_STATES.join(', ');
      throw refused('status', `phải là ${states}`, DATA_INVALID);
    }
    return this.views.day(day, { shift, status }, now);
  }

  get(request: TripRequest): Promise<DeliveryTripDetail> {
    return this.answer(request, () => Promise.resolve());
  }

  async setStops(
    request: TripStopsSetRequest,
    clock = () => new Date(),
  ): Promise<DeliveryTripDetail> {
    const deliveryIds = requireStops(request.deliveryIds);
    return this.answer(request, async ({ tripId, actorUserId }) => {
      const stopMinutes = await this.settings.get('delivery_stop_minutes');
      for (let tries = 0; tries < TRIES; tries += 1) {
        const roads = await this.drivingTimes.within(
          await this.trips.pointsWith(tripId, deliveryIds),
        );
        const isSaved = await this.trips.setStops({
          tripId,
          deliveryIds,
          stopMinutes,
          roads,
          actorUserId,
          clock,
        });
        if (isSaved) return;
      }
      throw new Refusal(TRY_AGAIN);
    });
  }

  /** Again: the same answer, and nobody is told twice. */
  async publish(
    request: TripRequest,
    clock = () => new Date(),
  ): Promise<DeliveryTripDetail> {
    return this.answer(request, async (work) => {
      const published = await this.trips.publish({
        ...work,
        sameDayCutoffTime: await this.settings.get(
          'delivery_same_day_cutoff_time',
        ),
        clock,
      });
      if (!published) return;
      this.notices.assigned(published.duty);
      this.arrivals.send(work.tripId, published.told);
    });
  }

  async reassign(
    request: TripReassignRequest,
    clock = () => new Date(),
  ): Promise<DeliveryTripDetail> {
    const reason = readReason(request.reason);
    const { SHIPPER_NOT_FOUND } = SCHEDULE_REASONS;
    return this.answer(
      request,
      async ({ tripId, actorUserId, shipperUserIds }) => {
        const shipperUserId = requireId(
          request.shipperUserId,
          SHIPPER_NOT_FOUND,
        );
        if (!shipperUserIds.includes(shipperUserId)) {
          throw new Refusal(SHIPPER_NOT_FOUND);
        }
        const changed = await this.trips.reassign({
          tripId,
          shipperUserId,
          reason,
          actorUserId,
          clock,
        });
        if (!changed) return;
        this.notices.takenAway(changed.before);
        this.notices.assigned(changed.after);
      },
    );
  }

  /** Again: the same answer. */
  async cancel(
    request: TripCancelRequest,
    clock = () => new Date(),
  ): Promise<DeliveryTripDetail> {
    const reason = readReason(request.reason);
    return this.answer(request, async ({ tripId, actorUserId }) => {
      const duty = await this.trips.cancel({
        tripId,
        reason,
        actorUserId,
        clock,
      });
      if (duty) this.notices.takenAway(duty);
    });
  }

  /** Again: the same answer. */
  async close(
    request: TripRequest,
    clock = () => new Date(),
  ): Promise<DeliveryTripDetail> {
    return this.answer(request, ({ tripId, actorUserId }) =>
      this.trips.close({ tripId, actorUserId, clock }),
    );
  }

  private answer(
    { actor, tripId }: TripRequest,
    work: (input: TripWork) => Promise<void>,
  ): Promise<DeliveryTripDetail> {
    return answerTrips(async () => {
      const { userId: actorUserId } = requireUserActor(
        parseVerifiedActor(actor),
      );
      const id = requireId(tripId, NOT_FOUND);
      const shipperUserIds = await this.staff.activeUserIds('DELIVERY_STAFF');
      await work({ tripId: id, actorUserId, shipperUserIds });
      return this.views.detail(id, shipperUserIds);
    });
  }
}

function readReason(value: string): string {
  return requireReason(value, TRIP_LIMITS.REASON_LENGTH, DATA_INVALID);
}

/** All of them, in the order of driving. A trip without stops is cancelled instead. */
function requireStops(values: readonly string[] = []): string[] {
  const ids = values.map((id) => id.toLowerCase());
  const { STOPS } = TRIP_LIMITS;
  if (!ids.length || ids.length > STOPS) {
    throw refused(
      'deliveryIds',
      `cần từ 1 đến ${STOPS} lần giao`,
      DATA_INVALID,
    );
  }
  if (!ids.every((id) => isUUID(id)) || new Set(ids).size !== ids.length) {
    throw refused(
      'deliveryIds',
      'cần là mã của các lần giao, mỗi mã một lần',
      DATA_INVALID,
    );
  }
  return ids;
}
