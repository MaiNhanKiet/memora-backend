import { Inject, Injectable, Logger } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  SHIPPER_TRIP_LIMITS,
  SHIPPER_TRIP_SCOPES,
  STAFF_DELIVERY_REASONS,
  TRIP_LIMITS,
  TRIP_REASONS,
  type ArrivalSoonRequest,
  type ParcelIssueRequest,
  type ShipperTripDetail,
  type ShipperTripListRequest,
  type ShipperTripListResponse,
  type ShipperTripRequest,
  type ShipperTripStartRequest,
  type VerifiedActor,
} from '@app/contracts';
import { Refusal } from '../../../shared/refusal';
import {
  DELIVERY_CODES,
  type DeliveryCodes,
} from '../../handover-codes/application/delivery-codes.port';
import { ArrivalNotices } from '../../shared/application/arrival-notices';
import {
  readNote,
  refused,
  requireId,
} from '../../shared/application/fulfillment-input';
import { DeliveryDayNotices } from './delivery-day-notices';
import { answerOwnTrip } from './own-trip-refusals';
import { toShipperStop, toShipperTrip } from './own-trip-view';
import { OWN_TRIP_READER, type OwnTripReader } from './own-trip.reader';
import {
  OWN_TRIP_REPOSITORY,
  type OwnTripRepository,
} from './own-trip.repository';

const { DATA_INVALID, NOT_FOUND } = TRIP_REASONS;

/** A shipper and the own trips. The Gateway has checked `delivery.execute`. */
@Injectable()
export class OwnTripsUseCases {
  private readonly logger = new Logger(OwnTripsUseCases.name);

  constructor(
    @Inject(OWN_TRIP_READER) private readonly reader: OwnTripReader,
    @Inject(OWN_TRIP_REPOSITORY) private readonly trips: OwnTripRepository,
    @Inject(DELIVERY_CODES) private readonly codes: DeliveryCodes,
    private readonly notices: DeliveryDayNotices,
    private readonly arrivals: ArrivalNotices,
  ) {}

  async list(
    { actor, scope }: ShipperTripListRequest,
    now = new Date(),
  ): Promise<ShipperTripListResponse> {
    const shipperUserId = shipperOf(actor);
    if (scope && !SHIPPER_TRIP_SCOPES.includes(scope)) {
      const scopes = SHIPPER_TRIP_SCOPES.join(', ');
      throw refused('scope', `phải là ${scopes}`, DATA_INVALID);
    }
    const trips = await this.reader.list(shipperUserId, scope || 'NOW', now);
    return { items: trips.map(toShipperTrip) };
  }

  async get({ actor, tripId }: ShipperTripRequest): Promise<ShipperTripDetail> {
    const shipperUserId = shipperOf(actor);
    return answerOwnTrip(() =>
      this.detail(requireId(tripId, NOT_FOUND), shipperUserId),
    );
  }

  /** Again: the same answer, the codes stay and nobody is told twice. */
  async start(
    request: ShipperTripStartRequest,
    clock = () => new Date(),
  ): Promise<ShipperTripDetail> {
    const shipperUserId = shipperOf(request.actor);
    const orderIds = readOrderIds(request.orderIds);
    return answerOwnTrip(async () => {
      const tripId = requireId(request.tripId, NOT_FOUND);
      const started = await this.trips.start({
        tripId,
        shipperUserId,
        orderIds,
        clock,
      });
      if (started) {
        await this.makeCodes(
          started.left.map(({ deliveryId }) => deliveryId),
          clock(),
        );
        this.notices.departed(started.left);
        this.arrivals.send(`start:${tripId}`, started.told);
      }
      return this.detail(tripId, shipperUserId);
    });
  }

  async reportIssue(
    { actor, deliveryId, note }: ParcelIssueRequest,
    clock = () => new Date(),
  ): Promise<ShipperTripDetail> {
    const shipperUserId = shipperOf(actor);
    const { NOTE_LENGTH } = SHIPPER_TRIP_LIMITS;
    const text = readNote(note, NOTE_LENGTH, DATA_INVALID);
    if (!text) throw refused('note', 'cần được ghi rõ', DATA_INVALID);
    return answerOwnTrip(async () => {
      const id = requireId(deliveryId, STAFF_DELIVERY_REASONS.NOT_FOUND);
      const { tripId, tripDate, order, isNew } = await this.trips.reportIssue({
        deliveryId: id,
        shipperUserId,
        note: text,
        clock,
      });
      if (isNew) this.notices.parcelIssue(id, order, tripDate);
      return this.detail(tripId, shipperUserId);
    });
  }

  /** Once for a delivery; after that the answer is the same and nothing is sent. */
  async announce(
    { actor, deliveryId, minutes }: ArrivalSoonRequest,
    clock = () => new Date(),
  ): Promise<ShipperTripDetail> {
    const shipperUserId = shipperOf(actor);
    const { ARRIVING_MINUTES_MIN, ARRIVING_MINUTES_MAX } = SHIPPER_TRIP_LIMITS;
    const inMinutes = minutes ?? SHIPPER_TRIP_LIMITS.ARRIVING_MINUTES_DEFAULT;
    if (
      !Number.isInteger(inMinutes) ||
      inMinutes < ARRIVING_MINUTES_MIN ||
      inMinutes > ARRIVING_MINUTES_MAX
    ) {
      throw refused(
        'minutes',
        `phải là số từ ${ARRIVING_MINUTES_MIN} đến ${ARRIVING_MINUTES_MAX}`,
        DATA_INVALID,
      );
    }
    return answerOwnTrip(async () => {
      const { tripId, soon } = await this.trips.announce({
        deliveryId: requireId(deliveryId, STAFF_DELIVERY_REASONS.NOT_FOUND),
        shipperUserId,
        minutes: inMinutes,
        clock,
      });
      if (soon) this.notices.soon(soon);
      return this.detail(tripId, shipperUserId);
    });
  }

  /** What every request about own trips answers with. */
  async detail(
    tripId: string,
    shipperUserId: string,
  ): Promise<ShipperTripDetail> {
    const trip = await this.reader.trip(tripId, shipperUserId);
    if (!trip) throw new Refusal(NOT_FOUND);
    const isClosed = trip.status === 'CLOSED';
    return {
      trip: toShipperTrip(trip),
      stops: trip.stops.map((stop) => toShipperStop(stop, isClosed)),
    };
  }

  /** The trip has left. A code that is not made now is made when its customer opens the order. */
  private async makeCodes(
    deliveryIds: readonly string[],
    now: Date,
  ): Promise<void> {
    try {
      for (const id of deliveryIds) await this.codes.show(id, now);
    } catch {
      this.logger.warn('A trip has left without all of its codes');
    }
  }
}

export function shipperOf(actor: VerifiedActor): string {
  return requireUserActor(parseVerifiedActor(actor)).userId;
}

function readOrderIds(values: readonly string[] = []): string[] {
  const ids = values.map((id) => id.toLowerCase());
  const isValid =
    ids.length <= TRIP_LIMITS.STOPS &&
    ids.every((id) => isUUID(id)) &&
    new Set(ids).size === ids.length;
  if (!isValid) {
    throw refused(
      'orderIds',
      'cần là mã của các đơn đã nhận, mỗi mã một lần',
      DATA_INVALID,
    );
  }
  return ids;
}
