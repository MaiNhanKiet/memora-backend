import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  DELIVERY_FAILURES,
  NOT_DELIVERED_REASONS,
  SHIPPER_TRIP_LIMITS,
  SHIPPER_TRIP_REASONS,
  STAFF_DELIVERY_REASONS,
  type DeliveryCompleteRequest,
  type DeliveryFailRequest,
  type ShipperTripDetail,
} from '@app/contracts';
import { EvidenceFiles } from '../../../shared/experience-grpc/evidence-files';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import { Refusal } from '../../../shared/refusal';
import {
  DELIVERY_CODES,
  type CodeCheck,
  type DeliveryCodes,
} from '../../handover-codes/application/delivery-codes.port';
import { ArrivalNotices } from '../../shared/application/arrival-notices';
import {
  readNote,
  refused,
  requireId,
} from '../../shared/application/fulfillment-input';
import { failureReason } from '../domain/failure-reasons';
import { DeliveryDayNotices } from './delivery-day-notices';
import {
  DELIVERY_RESULT_REPOSITORY,
  type DeliveryResultRepository,
  type Failure,
  type StopState,
} from './delivery-result.repository';
import { answerOwnTrip } from './own-trip-refusals';
import { OwnTripsUseCases, shipperOf } from './own-trips.use-cases';

const { DATA_INVALID, NOT_FOUND } = STAFF_DELIVERY_REASONS;

/** How a stop ends. The Gateway has checked `delivery.execute`. */
@Injectable()
export class DeliveryResultsUseCases {
  constructor(
    @Inject(DELIVERY_RESULT_REPOSITORY)
    private readonly results: DeliveryResultRepository,
    @Inject(DELIVERY_CODES) private readonly codes: DeliveryCodes,
    private readonly settings: PlatformSettings,
    private readonly evidence: EvidenceFiles,
    private readonly notices: DeliveryDayNotices,
    private readonly arrivals: ArrivalNotices,
    private readonly trips: OwnTripsUseCases,
    private readonly memories: RingMemories,
  ) {}

  /** Only with the code of the customer (FUL-08). Again after success: the same answer. */
  async complete(
    { actor, deliveryId, code }: DeliveryCompleteRequest,
    clock = () => new Date(),
  ): Promise<ShipperTripDetail> {
    const shipperUserId = shipperOf(actor);
    const typed = code.trim();
    if (!/^\d{6}$/.test(typed)) {
      throw refused('code', 'gồm 6 chữ số', DATA_INVALID);
    }
    return answerOwnTrip(async () => {
      const id = requireId(deliveryId, NOT_FOUND);
      const stop = await this.results.find(id, shipperUserId);
      if (!stop.isDelivered) {
        await this.deliver({ stop, shipperUserId, code: typed }, clock);
      }
      return this.trips.detail(stop.tripId, shipperUserId);
    });
  }

  /** Again with the same words: the same answer. */
  async fail(
    request: DeliveryFailRequest,
    clock = () => new Date(),
  ): Promise<ShipperTripDetail> {
    const shipperUserId = shipperOf(request.actor);
    const failure = readFailure(request);
    return answerOwnTrip(async () => {
      const deliveryId = requireId(request.deliveryId, NOT_FOUND);
      const { tripId, isOnTheWay } = await this.results.find(
        deliveryId,
        shipperUserId,
      );
      const { evidenceAssetId } = failure;
      if (
        isOnTheWay &&
        evidenceAssetId &&
        !(await this.evidence.isUsable(evidenceAssetId, shipperUserId))
      ) {
        throw new Refusal(SHIPPER_TRIP_REASONS.EVIDENCE_NOT_USABLE);
      }
      const failed = await this.results.fail({
        deliveryId,
        shipperUserId,
        failure,
        stopMinutes: await this.settings.get('delivery_stop_minutes'),
        clock,
      });
      if (failed) {
        await this.codes.drop(deliveryId);
        this.notices.failed(deliveryId, failed.order);
        this.arrivals.send(`after:${deliveryId}`, failed.told);
      }
      return this.trips.detail(tripId, shipperUserId);
    });
  }

  private async deliver(
    {
      stop,
      shipperUserId,
      code,
    }: { stop: StopState; shipperUserId: string; code: string },
    clock: () => Date,
  ): Promise<void> {
    const { deliveryId } = stop;
    if (!stop.isOnTheWay) {
      throw new Refusal(SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY);
    }
    const [maxTries, warrantyMonths, stopMinutes] = await Promise.all([
      this.settings.get('delivery_code_max_attempts'),
      this.settings.get('warranty_months'),
      this.settings.get('delivery_stop_minutes'),
    ]);
    const check = await this.codes.check(deliveryId, code, maxTries);
    if (check.kind === 'LOCKED_NOW') this.notices.codeLocked(deliveryId, stop);
    if (check.kind === 'MISSING') {
      // The same request can have come twice: the other one was right and took the code away.
      const { isDelivered } = await this.results.find(
        deliveryId,
        shipperUserId,
      );
      if (isDelivered) return;
    }
    if (check.kind !== 'RIGHT') throw refusalOf(check);
    const done = await this.results.complete({
      deliveryId,
      shipperUserId,
      warrantyMonths,
      stopMinutes,
      clock,
    });
    if (!done) return;
    await this.codes.drop(deliveryId);
    this.notices.completed(done.order, done.warrantyUntil);
    void this.memories.follow(done.order.orderId);
    this.arrivals.send(`after:${deliveryId}`, done.told);
  }
}

function refusalOf(check: CodeCheck): Refusal {
  const { CODE_LOCKED, CODE_MISSING, CODE_WRONG } = SHIPPER_TRIP_REASONS;
  if (check.kind === 'MISSING') return new Refusal(CODE_MISSING);
  if (check.kind !== 'WRONG') return new Refusal(CODE_LOCKED);
  return new Refusal(CODE_WRONG, [
    {
      field: 'code',
      code: CODE_WRONG,
      message: `Mã nhận hàng không đúng, còn ${check.triesLeft} lần nhập.`,
    },
  ]);
}

function readFailure(request: DeliveryFailRequest): Failure {
  const { result, reason, evidenceAssetId } = request;
  if (!DELIVERY_FAILURES.includes(result)) {
    const results = DELIVERY_FAILURES.join(', ');
    throw refused('result', `phải là ${results}`, DATA_INVALID);
  }
  const known = failureReason(result, reason);
  if (!known) {
    const reasons = NOT_DELIVERED_REASONS[result].join(', ');
    throw refused('reason', `phải là ${reasons}`, DATA_INVALID);
  }
  const { NOTE_LENGTH } = SHIPPER_TRIP_LIMITS;
  const note = readNote(request.note, NOTE_LENGTH, DATA_INVALID);
  if (reason === 'OTHER' && !note) {
    throw refused('note', 'cần được ghi rõ khi chọn lý do khác', DATA_INVALID);
  }
  if (evidenceAssetId && !isUUID(evidenceAssetId)) {
    throw refused('evidenceAssetId', 'không phải mã ảnh', DATA_INVALID);
  }
  if (result === 'REJECTED' && !note && !evidenceAssetId) {
    throw refused(
      'note',
      'cần ghi chú hoặc ảnh khi người nhận từ chối nhẫn',
      DATA_INVALID,
    );
  }
  return {
    ...known,
    result,
    reason,
    note,
    evidenceAssetId: evidenceAssetId?.toLowerCase() || undefined,
  };
}
