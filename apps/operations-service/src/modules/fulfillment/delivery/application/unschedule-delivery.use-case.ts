import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { UnscheduleDeliveryRequest } from '@app/contracts';
import {
  DELIVERY_UNSCHEDULE,
  type DeliveryUnscheduleRepository,
} from './delivery-unschedule.repository';

export const UNSCHEDULE_REASON_MAX_LENGTH = 1000;

/**
 * B5 (Leader decision 09/12/2026): a Manager removes a valid home-delivery booking whose trip is
 * not released yet and invites the customer to choose a new date for free. Unlike
 * REQUEUE_DELIVERY (an incident on the road) no new delivery attempt is opened and nothing counts
 * toward the attempt limit. Commerce credit is not touched.
 */
@Injectable()
export class UnscheduleDeliveryUseCase {
  constructor(
    @Inject(DELIVERY_UNSCHEDULE)
    private readonly repository: DeliveryUnscheduleRepository,
  ) {}

  async execute(request: UnscheduleDeliveryRequest, actorId: string) {
    const reason = request.reason?.trim() ?? '';
    if (
      !isUUID(request.orderId) ||
      !isUUID(request.requestId) ||
      (request.expectedAppointmentId !== undefined &&
        !isUUID(request.expectedAppointmentId)) ||
      !reason ||
      reason.length > UNSCHEDULE_REASON_MAX_LENGTH
    )
      throw new BadRequestException('Invalid delivery unschedule request');
    return this.repository.unschedule({
      orderId: request.orderId.toLowerCase(),
      requestId: request.requestId.toLowerCase(),
      reason,
      actorId,
      ...(request.expectedAppointmentId !== undefined && {
        expectedAppointmentId: request.expectedAppointmentId.toLowerCase(),
      }),
    });
  }
}
