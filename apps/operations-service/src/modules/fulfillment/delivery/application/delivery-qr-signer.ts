import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export interface DeliveryQrScope {
  orderId: string;
  deliveryId: string;
  appointmentId: string;
  sessionId: string;
  ownerIdentityId: string;
  finalConfirmationId: string;
  recipientName: string;
  nonce: string;
  expiresAt: Date;
}

@Injectable()
export class DeliveryQrSigner {
  constructor(private readonly config: ConfigService) {}

  issue(scope: DeliveryQrScope): string {
    const secret = this.config.get<string>('operations.pickupQrSecret');
    if (!secret)
      throw new ServiceUnavailableException(
        'Delivery QR signing is unavailable',
      );
    return createHmac('sha256', secret)
      .update(
        JSON.stringify([
          'SALE_DELIVERY',
          scope.orderId,
          scope.deliveryId,
          scope.appointmentId,
          scope.sessionId,
          scope.ownerIdentityId,
          scope.finalConfirmationId,
          scope.recipientName,
          scope.nonce,
          scope.expiresAt.toISOString(),
        ]),
      )
      .digest('base64url');
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  matches(token: string, hash: string): boolean {
    const stored = Buffer.from(hash, 'hex');
    const actual = Buffer.from(this.hash(token), 'hex');
    return stored.length === actual.length && timingSafeEqual(stored, actual);
  }
}
