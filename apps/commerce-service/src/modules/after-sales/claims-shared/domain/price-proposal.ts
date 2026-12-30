import {
  CLAIM_REASONS,
  CLAIM_SERVICE_REFUSALS,
  type ClaimCoverage,
} from '@app/contracts';
import type { ErrorReason } from '@app/common';
import { materialAmount } from '../../../shared/price-book/material-amount';
import { Refusal } from '../../../shared/refusal';
import { amountOf, type NewLine } from './claim-change';
import {
  coverageRefusal,
  type OfferedService,
  type RepairOffers,
} from './repair-offers';
import {
  paidFeeOf,
  type StoredClaim,
  type StoredLine,
  type UsedStone,
} from './stored-claim';

export interface WantedService {
  readonly serviceId: string;
  readonly coverage: ClaimCoverage;
  readonly quantity: number;
  readonly note?: string;
  /** Decimal text, for the whole line. */
  readonly metalGrams?: string;
  readonly stones: readonly UsedStone[];
}

const REFUSAL_TEXTS: Readonly<Record<string, string>> = {
  [CLAIM_SERVICE_REFUSALS.NOT_ACTIVE]: 'đã ngừng, mời bạn chọn dịch vụ khác',
  [CLAIM_SERVICE_REFUSALS.OTHER_TYPE]:
    'không thuộc loại dịch vụ của cách tính phí này',
  [CLAIM_SERVICE_REFUSALS.WARRANTY_ENDED]: 'nhẫn đã hết hạn bảo hành',
  [CLAIM_SERVICE_REFUSALS.NOT_DONE_BEFORE]:
    'nhẫn này chưa từng làm dịch vụ này',
  [CLAIM_SERVICE_REFUSALS.SERVICE_WARRANTY_ENDED]:
    'lần làm trước đã hết hạn bảo hành dịch vụ',
};
const PAID_ALREADY =
  'Khách đã trả phí sửa của yêu cầu này nên không thu thêm được. Mời bạn chọn cách tính phí khác.';

/**
 * The lines of a proposal with the prices of now. Nobody types an amount: labour comes from the price list,
 * material from Pricing (AFT-13). Only PAID_MAINTENANCE costs something.
 */
export function priceProposal(
  wanted: readonly WantedService[],
  offers: RepairOffers,
  sentAt: Date,
): NewLine[] {
  const services = wanted.map((item, index) =>
    findService(item, index, offers, sentAt),
  );
  const refusals = services.filter((found) => 'message' in found);
  if (refusals.length > 0) {
    throw new Refusal(CLAIM_REASONS.SERVICE_NOT_POSSIBLE, refusals);
  }
  requireStones(wanted, offers);
  return wanted.map((item, index) => {
    const service = services[index] as OfferedService;
    const isPaid = item.coverage === 'PAID_MAINTENANCE';
    return {
      ...item,
      serviceName: service.name,
      unitPriceVnd: isPaid ? (service.priceVnd ?? 0n) : 0n,
      materialFeeVnd: isPaid ? materialFee(item, index, offers) : 0n,
    };
  });
}

/** A claim takes one fee. It was paid when the store lost the ring, and the customer wanted no other plan. */
export function requireOneFee(
  claim: Pick<StoredClaim, 'history'>,
  lines: readonly NewLine[],
): void {
  if (paidFeeOf(claim) > 0n && amountOf(lines) > 0n) {
    throw new Refusal(CLAIM_REASONS.SERVICE_NOT_POSSIBLE, [
      { code: CLAIM_SERVICE_REFUSALS.FEE_PAID_BEFORE, message: PAID_ALREADY },
    ]);
  }
}

/** Labour at the price of now for what the customer has not agreed to yet; the rest stays (AFT-12). */
export function atCurrentPrice<
  Line extends Pick<
    StoredLine,
    'coverage' | 'unitPriceVnd' | 'currentPriceVnd'
  >,
>(line: Line): Line {
  return line.coverage === 'PAID_MAINTENANCE' && line.currentPriceVnd
    ? { ...line, unitPriceVnd: line.currentPriceVnd }
    : line;
}

function findService(
  { serviceId, coverage }: WantedService,
  index: number,
  offers: RepairOffers,
  sentAt: Date,
): OfferedService | ErrorReason {
  const service = offers.services.find(({ id }) => id === serviceId);
  const code = service?.isActive
    ? coverageRefusal(coverage, service, offers, sentAt)
    : CLAIM_SERVICE_REFUSALS.NOT_ACTIVE;
  if (service && !code) return service;
  const reason = code ?? CLAIM_SERVICE_REFUSALS.NOT_ACTIVE;
  return {
    code: reason,
    message: `${service?.name ?? 'Dịch vụ này'}: ${REFUSAL_TEXTS[reason]}`,
    field: `services[${index}]`,
  };
}

/** Only stones of this ring, and never more than it has at that place, over all lines together. */
function requireStones(
  wanted: readonly WantedService[],
  { stones }: RepairOffers,
): void {
  const used = new Map<string, number>();
  wanted.forEach((item, line) =>
    item.stones.forEach(({ componentId, quantity }, index) => {
      const place = stones.find((stone) => stone.componentId === componentId);
      const total = (used.get(componentId) ?? 0) + quantity;
      used.set(componentId, total);
      if (!place || total > place.quantity) {
        throw new Refusal(CLAIM_REASONS.DATA_INVALID, [
          {
            code: 'VALUE_INVALID',
            message: place
              ? `Vị trí ${place.positionCode} chỉ có ${place.quantity} viên đá`
              : 'Nhẫn này không có viên đá đó',
            field: `services[${line}].stones[${index}]`,
          },
        ]);
      }
    }),
  );
}

function materialFee(
  { metalGrams, stones }: WantedService,
  index: number,
  offers: RepairOffers,
): bigint {
  let fee = 0n;
  if (metalGrams !== undefined) {
    const price = offers.metal?.pricePerGramVnd;
    if (price === undefined) {
      throw priceMissing(
        offers.metal?.name ?? 'Vật liệu của nhẫn',
        `services[${index}].metalGrams`,
      );
    }
    fee += materialAmount(metalGrams, price);
  }
  for (const { componentId, quantity } of stones) {
    const stone = offers.stones.find(
      (place) => place.componentId === componentId,
    );
    if (stone?.priceVnd === undefined) {
      throw priceMissing(stone?.name ?? 'Đá', `services[${index}].stones`);
    }
    fee += stone.priceVnd * BigInt(quantity);
  }
  return fee;
}

function priceMissing(name: string, field: string): Refusal {
  return new Refusal(CLAIM_REASONS.MATERIAL_PRICE_MISSING, [
    {
      code: CLAIM_REASONS.MATERIAL_PRICE_MISSING,
      message: `${name} chưa có giá, mời Quản lý nhập giá trước`,
      field,
    },
  ]);
}
