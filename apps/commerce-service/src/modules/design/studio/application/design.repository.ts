import type { DesignStatus, DesignType } from '@app/contracts';
import type {
  DesignContent,
  RingDesign,
} from '../../shared/domain/ring-design';

export const DESIGN_REPOSITORY = Symbol('DESIGN_REPOSITORY');

export interface DesignPage {
  readonly status?: DesignStatus;
  readonly designType?: DesignType;
  readonly skip: number;
  readonly take: number;
}

/** Why a design was not deleted. */
export type DeleteRefusal = 'MISSING' | 'IN_CART' | 'ORDERED' | 'QUOTED';

export interface DeletedDesign {
  /** Files of the blanks made by AI. Nothing uses them any more. */
  readonly modelIds: readonly string[];
}

/** `design.ring_designs`. The `ai_versions` of a row are never changed. */
export interface DesignRepository {
  /** Newest change first. */
  list(
    customerId: string,
    page: DesignPage,
  ): Promise<{ readonly items: RingDesign[]; readonly total: number }>;
  find(customerId: string, designId: string): Promise<RingDesign | undefined>;
  /** Undefined, with nothing saved, when the customer already has `draftLimit` drafts. */
  insert(
    customerId: string,
    design: DesignContent,
    draftLimit: number,
  ): Promise<RingDesign | undefined>;
  /** False, with nothing saved, when the design is gone or was changed after `readAt`. */
  replace(
    customerId: string,
    design: RingDesign,
    readAt: Date,
  ): Promise<boolean>;
  delete(
    customerId: string,
    designId: string,
  ): Promise<DeletedDesign | DeleteRefusal>;
}
