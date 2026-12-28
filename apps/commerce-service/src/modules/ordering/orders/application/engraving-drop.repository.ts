export const ENGRAVING_DROP_REPOSITORY = Symbol('ENGRAVING_DROP_REPOSITORY');

export interface EngravingDrop {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly zoneCode: string;
  readonly reason: string;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface EngravingDropRepository {
  /**
   * The engraving is gone, the ring costs its fee less, and money above the new total waits as a
   * refund: all in one transaction. Gives a code of ORDER_REASONS or RING_ENGRAVING_REASONS, with
   * nothing changed, when it cannot be done.
   */
  drop(drop: EngravingDrop): Promise<
    | {
        /** A drawing nothing points at any more. */
        readonly artworkAssetId?: string;
      }
    | { readonly refused: string }
  >;
}
