import type { RingDesign } from '../../shared/domain/ring-design';
import type { BlankRefusal } from '../domain/blank-refusal';

export const BLANK_DESIGNS = Symbol('BLANK_DESIGNS');

/** One finished blank of a design (`ai_versions`). */
export interface BlankVersion {
  readonly glbAssetId: string;
  readonly createdAt: string;
}

export interface NewBlankVersion {
  readonly glbAssetId: string;
  readonly prompt: string;
  readonly userInput: string;
  readonly analysis: Readonly<Record<string, unknown>>;
  readonly referenceAssetId?: string;
}

export interface BlankDesign {
  readonly design: RingDesign;
  /** Oldest first. */
  readonly versions: readonly BlankVersion[];
}

/** `design.ring_designs` with its `ai_versions`. */
export interface BlankDesigns {
  find(customerId: string, designId: string): Promise<BlankDesign | undefined>;
  /** Adds it and uses it. Undefined: done, also when it was there already. */
  addVersion(
    customerId: string,
    designId: string,
    version: NewBlankVersion,
  ): Promise<BlankRefusal | 'MISSING' | undefined>;
  selectVersion(
    customerId: string,
    designId: string,
    glbAssetId: string,
  ): Promise<RingDesign | BlankRefusal | 'MISSING' | 'NOT_A_VERSION'>;
}
