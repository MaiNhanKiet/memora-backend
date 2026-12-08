import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  ListOrderCaptureSessionsRequest,
  ListOrderCaptureSessionsResponse,
} from '@app/contracts';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContextPort,
} from '../../shared/order-context/order-personalization-context.port';
import { CaptureCommandLog } from './capture-command-log';
import {
  CAPTURE_CONFIG,
  expiryWindow,
  type CaptureConfig,
} from './capture.config';
import { captureErrors, CaptureReason } from './capture.errors';
import { toCaptureSession } from './capture.mapper';
import {
  CAPTURE_REPOSITORY,
  type CaptureRepository,
} from './capture.repository';
import { requireUuid } from './capture.validation';

/**
 * PERSO-043. Store staff (SOURCE_CAPTURE, no store scoping, D-P-11) find the sessions of an
 * order again, with the processing status of the accepted source. No biometric data.
 */
@Injectable()
export class ListOrderCaptureSessionsUseCase {
  constructor(
    @Inject(CAPTURE_REPOSITORY) private readonly sessions: CaptureRepository,
    @Inject(CAPTURE_CONFIG) private readonly config: CaptureConfig,
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly orders: OrderPersonalizationContextPort,
    private readonly log: CaptureCommandLog,
  ) {}

  async execute(
    request: ListOrderCaptureSessionsRequest,
  ): Promise<ListOrderCaptureSessionsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const orderId = requireUuid(
      request.orderId,
      CaptureReason.INVALID_ORDER_ID,
    );
    // Throws (503) when Commerce is down: fail closed, never "not found".
    const order = await this.orders.getOrderPersonalizationContext(orderId);
    if (order === undefined) {
      throw captureErrors.notFound(CaptureReason.ORDER_NOT_FOUND);
    }
    const records = await this.sessions.listSessionsForOrder(
      orderId,
      expiryWindow(this.config, new Date()),
    );
    const pending = await this.log.pendingFor(records);
    return {
      items: records.map((record) =>
        toCaptureSession(record, this.config, pending.get(record.id)),
      ),
    };
  }
}
