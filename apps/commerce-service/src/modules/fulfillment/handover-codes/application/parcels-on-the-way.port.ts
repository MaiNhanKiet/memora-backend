export const PARCELS_ON_THE_WAY = Symbol('PARCELS_ON_THE_WAY');

export interface ParcelsOnTheWay {
  /** Nothing for an order of somebody else; without `deliveryId` its rings are not on the way. */
  find(
    orderId: string,
    customerId: string,
  ): Promise<{ readonly deliveryId?: string } | undefined>;
}
