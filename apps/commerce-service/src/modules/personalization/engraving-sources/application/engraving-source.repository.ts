import type { SourceType } from '@app/contracts';

export const ENGRAVING_SOURCE_REPOSITORY = Symbol(
  'ENGRAVING_SOURCE_REPOSITORY',
);

/** One row of `personalization.engraving_sources`. */
export interface StoredSource {
  readonly id: string;
  readonly sourceType: SourceType;
  readonly name: string;
  /** The uploaded file first. Empty when the source was deleted. */
  readonly assetIds: readonly string[];
  /** Of a sound wave that was cleaned. */
  readonly durationMs?: number;
  readonly consentVersion: string;
  readonly consentedAt: Date;
  readonly createdAt: Date;
  readonly isDeleted: boolean;
}

export interface NewRecording {
  readonly name: string;
  readonly assetId: string;
  /** The canonical recording made from it. */
  readonly processedAssetId: string;
  readonly consentVersion: string;
}

export interface EngravingSourceRepository {
  /** Newest first, without the deleted ones. */
  list(customerId: string, sourceType?: SourceType): Promise<StoredSource[]>;
  /** Deleted ones too. */
  find(customerId: string, sourceId: string): Promise<StoredSource | undefined>;
  /** The source this file belongs to, as the uploaded or as the cleaned one. */
  findByAsset(
    customerId: string,
    assetId: string,
  ): Promise<StoredSource | undefined>;
  /**
   * The source that already has this file, or a new one. Undefined, with nothing saved, when the
   * customer already has `limit` sources.
   */
  addRecording(
    customerId: string,
    recording: NewRecording,
    limit: number,
  ): Promise<StoredSource | undefined>;
  /** Undefined when there is no such source, or it was deleted. */
  rename(
    customerId: string,
    sourceId: string,
    name: string,
  ): Promise<StoredSource | undefined>;
  /** An order that is not over yet has it on one of its rings. */
  isInUse(sourceId: string): Promise<boolean>;
  /** Forgets the files and leaves a trace in the audit log. Nothing happens the second time. */
  markDeleted(
    customerId: string,
    sourceId: string,
    actorUserId: string,
  ): Promise<void>;
}
