import type {
  NoticedOrder,
  OpenPrint,
  PrintPlace,
} from '../../shared/domain/open-print';

export const PRINT_ORDERS = Symbol('PRINT_ORDERS');

/** An accepted print with its files, all of them stored. */
export interface AcceptedPrint {
  /** Also the id of the session, so one session never gives two sources. */
  readonly sourceId: string;
  readonly orderId: string;
  readonly customerId: string;
  readonly name: string;
  readonly rawAssetId: string;
  readonly cleanedAssetId: string;
  readonly consentVersion: string;
  readonly consentedAt: Date;
  readonly capturedByUserId: string;
  readonly engravings: readonly (PrintPlace & {
    readonly artworkAssetId: string;
  })[];
}

export interface PrintOrders {
  /** Refuses unless each engraving can get a print now: see `requireOpenPrints`. */
  require(
    orderId: string,
    places: readonly PrintPlace[],
  ): Promise<{ readonly order: NoticedOrder; readonly prints: OpenPrint[] }>;
  /**
   * The source and all its engravings in one transaction, after the same checks. Gives the drawings
   * that were replaced.
   */
  save(print: AcceptedPrint): Promise<{ readonly replacedAssetIds: string[] }>;
  /** The cleaned file of a source, when it was saved. */
  cleanedFileOf(sourceId: string): Promise<string | undefined>;
  /** Those that no source points at. */
  unusedFiles(assetIds: readonly string[]): Promise<string[]>;
  /** Fingerprints of the storage that no source points at, stored before then. */
  unusedFingerprints(storedBefore: Date, limit: number): Promise<string[]>;
}
