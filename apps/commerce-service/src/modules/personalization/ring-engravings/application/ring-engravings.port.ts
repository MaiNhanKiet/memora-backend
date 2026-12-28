import type {
  NoticedOrder,
  OpenPrint,
  PrintPlace,
} from '../../shared/domain/open-print';
import type { WaitingOrder } from '../domain/reminder';
import type { StoredEngraving } from '../domain/ring-engraving';

export const RING_ENGRAVINGS = Symbol('RING_ENGRAVINGS');

export interface CustomerRing {
  readonly orderId: string;
  readonly customerId: string;
  readonly ringItemId: string;
}

export interface EngravedRing {
  readonly order: NoticedOrder & { readonly isProcessing: boolean };
  /** By zone. */
  readonly engravings: readonly StoredEngraving[];
  readonly isReady: boolean;
}

/** Every change takes the lock of the order, so two of them never mix. */
export interface RingEngravingRepository {
  /** Refuses a ring that is not the customer's. */
  find(ring: CustomerRing): Promise<EngravedRing>;
  /** Refuses unless the engraving can get a print: see `requireOpenPrints`. */
  requirePrint(
    orderId: string,
    customerId: string,
    place: PrintPlace,
  ): Promise<OpenPrint>;
  /** A fingerprint of the customer that is not deleted. */
  findPrint(
    customerId: string,
    sourceId: string,
  ): Promise<{ readonly cleanedAssetId?: string } | undefined>;
  /** Gives the drawing that was replaced. */
  usePrint(input: {
    readonly orderId: string;
    readonly customerId: string;
    readonly place: PrintPlace;
    readonly sourceId: string;
    readonly artworkAssetId: string;
  }): Promise<string | undefined>;
  isArtworkUsed(assetId: string): Promise<boolean>;
  /** Refuses another token than that of the engravings as they are now. */
  confirm(
    ring: CustomerRing & { readonly token: string },
  ): Promise<{ readonly order: NoticedOrder; readonly becameReady: boolean }>;
  /** Gives the drawing that was taken away. */
  retake(input: {
    readonly orderId: string;
    readonly customerId: string;
    readonly place: PrintPlace;
  }): Promise<string | undefined>;
  /** Those that wait since before then, by order id after `afterId`. */
  listWaiting(
    before: Date,
    limit: number,
    afterId?: string,
  ): Promise<WaitingOrder[]>;
}
