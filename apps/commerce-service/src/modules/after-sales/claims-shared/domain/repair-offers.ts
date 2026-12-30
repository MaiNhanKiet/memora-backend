import {
  CLAIM_COVERAGES,
  CLAIM_SERVICE_REFUSALS,
  type CareServiceType,
  type ClaimCoverage,
} from '@app/contracts';
import { vietnamDate } from '../../../shared/vietnam-day';

/** What can be proposed for one ring, with the prices of now. */
export interface RepairOffers {
  /** Last day of the warranty of the ring (`YYYY-MM-DD`). Absent: none. */
  readonly warrantyUntil?: string;
  readonly services: readonly OfferedService[];
  readonly metal?: {
    readonly name: string;
    readonly pricePerGramVnd?: bigint;
  };
  readonly stones: readonly OfferedStone[];
}

export interface OfferedService {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: CareServiceType;
  readonly priceVnd?: bigint;
  readonly durationDays: number;
  readonly isActive: boolean;
  /** The work was done before on this ring and is under its own warranty until this day. */
  readonly redoneFreeUntil?: string;
}

export interface OfferedStone {
  readonly componentId: string;
  readonly name: string;
  readonly positionCode: string;
  readonly quantity: number;
  readonly priceVnd?: bigint;
  /** Lost in a repair that was stopped. */
  readonly missing: number;
}

/** Why `coverage` does not cover the service, or nothing. `sentAt`: when the claim was first sent. */
export function coverageRefusal(
  coverage: ClaimCoverage,
  service: OfferedService,
  { warrantyUntil }: Pick<RepairOffers, 'warrantyUntil'>,
  sentAt: Date,
): string | undefined {
  const {
    OTHER_TYPE,
    WARRANTY_ENDED,
    NOT_DONE_BEFORE,
    SERVICE_WARRANTY_ENDED,
  } = CLAIM_SERVICE_REFUSALS;
  const day = vietnamDate(sentAt);
  if (coverage === 'SERVICE_WARRANTY') {
    const { redoneFreeUntil } = service;
    if (!redoneFreeUntil) return NOT_DONE_BEFORE;
    return day <= redoneFreeUntil ? undefined : SERVICE_WARRANTY_ENDED;
  }
  if (service.type !== coverage) return OTHER_TYPE;
  if (coverage !== 'WARRANTY') return undefined;
  return warrantyUntil && day <= warrantyUntil ? undefined : WARRANTY_ENDED;
}

export function coveragesOf(
  service: OfferedService,
  offers: Pick<RepairOffers, 'warrantyUntil'>,
  sentAt: Date,
): ClaimCoverage[] {
  return CLAIM_COVERAGES.filter(
    (coverage) => !coverageRefusal(coverage, service, offers, sentAt),
  );
}

/** The ring, or work that was done on it, is under warranty. */
export function isCovered(
  offers: Pick<RepairOffers, 'warrantyUntil' | 'services'>,
  sentAt: Date,
): boolean {
  const day = vietnamDate(sentAt);
  return (
    isUnderWarranty(offers, sentAt) ||
    offers.services.some(
      ({ redoneFreeUntil }) =>
        redoneFreeUntil !== undefined && day <= redoneFreeUntil,
    )
  );
}

export function isUnderWarranty(
  { warrantyUntil }: Pick<RepairOffers, 'warrantyUntil'>,
  sentAt: Date,
): boolean {
  return warrantyUntil !== undefined && vietnamDate(sentAt) <= warrantyUntil;
}
