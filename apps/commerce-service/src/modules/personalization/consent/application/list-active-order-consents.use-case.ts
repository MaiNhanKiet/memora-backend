import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type { ListConsentsRequest, ListConsentsResponse } from '@app/contracts';
import { ConsentReason } from './consent.errors';
import { toConsent } from './consent.mapper';
import {
  CONSENT_REPOSITORY,
  type ConsentRepository,
} from './consent.repository';
import { requireUuid } from './consent.validation';

/**
 * G04.2a. Staff read of the ACCEPTED consents of an order (consent id, type, policy version,
 * accepted time and the ring items allowed for capture). Carries no evidence or biometric data.
 */
@Injectable()
export class ListActiveOrderConsentsUseCase {
  constructor(
    @Inject(CONSENT_REPOSITORY) private readonly consents: ConsentRepository,
  ) {}

  async execute(request: ListConsentsRequest): Promise<ListConsentsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const orderId = requireUuid(
      request.orderId,
      ConsentReason.INVALID_ORDER_ID,
    );
    const records = await this.consents.listActiveByOrder(orderId);
    return { items: records.map(toConsent) };
  }
}
