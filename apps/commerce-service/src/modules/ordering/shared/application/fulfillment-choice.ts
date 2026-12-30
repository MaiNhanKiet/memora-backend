import { BadRequestException } from '@nestjs/common';
import {
  FULFILLMENT_METHODS,
  ORDER_LIMITS,
  RECIPIENT_PHONE_PATTERN,
  type FulfillmentMethod,
  type OrderAddress,
} from '@app/contracts';
import type { DeliveryPoint } from '../domain/stored-order';

/** How the customer gets the rings. */
export interface FulfillmentChoice {
  readonly method: FulfillmentMethod;
  /** Exactly with DELIVERY. */
  readonly address?: DeliveryPoint;
}

export interface Recipient {
  readonly name: string;
  readonly phone?: string;
}

export function readFulfillment(request: {
  readonly fulfillmentMethod: string;
  readonly deliveryAddress?: OrderAddress | null;
}): FulfillmentChoice {
  const method = FULFILLMENT_METHODS.find(
    (item) => item === request.fulfillmentMethod,
  );
  const { deliveryAddress } = request;
  if (!method || (method === 'DELIVERY') !== Boolean(deliveryAddress)) {
    throw invalid('An address belongs to DELIVERY, and only to it');
  }
  if (!deliveryAddress) return { method };
  // 0 is not on the wire.
  const { lat = 0, lng = 0 } = deliveryAddress;
  const isOnEarth = Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!isOnEarth) throw invalid('The point is not on the map');
  const note = deliveryAddress.note?.trim();
  if (note && note.length > ORDER_LIMITS.NOTE_LENGTH) {
    throw invalid('The note is too long');
  }
  return {
    method,
    address: {
      address: readText(deliveryAddress.address, ORDER_LIMITS.ADDRESS_LENGTH),
      lat,
      lng,
      ...(note && { note }),
    },
  };
}

export function readRecipient(request: {
  readonly recipientName: string;
  readonly recipientPhone?: string;
}): Recipient {
  const phone = request.recipientPhone?.replace(/[\s.-]/g, '');
  if (phone && !RECIPIENT_PHONE_PATTERN.test(phone)) {
    throw invalid('The phone number is not valid');
  }
  return {
    name: readText(request.recipientName, ORDER_LIMITS.NAME_LENGTH),
    ...(phone && { phone }),
  };
}

function readText(value: string, maxLength: number): string {
  const text = value.trim();
  if (text === '' || text.length > maxLength) {
    throw invalid('A text is empty or too long');
  }
  return text;
}

/** The Gateway has already told the customer which field is wrong. */
function invalid(message: string): BadRequestException {
  return new BadRequestException(message);
}
