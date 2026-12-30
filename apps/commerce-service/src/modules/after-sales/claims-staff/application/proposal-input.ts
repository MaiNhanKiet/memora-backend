import { isUUID } from 'class-validator';
import {
  CLAIM_COVERAGES,
  CLAIM_LIMITS,
  type ClaimProposeRequest,
  type ClaimResolution,
  type ProposedService,
} from '@app/contracts';
import {
  readAmount,
  readText,
  refused,
  requireOneOf,
} from '../../claims-shared/application/claim-input';
import type {
  MoneyBack,
  PlanDetails,
} from '../../claims-shared/domain/claim-change';
import type { WantedService } from '../../claims-shared/domain/price-proposal';

/** Grams with at most 3 decimals. */
const GRAMS_PATTERN = /^\d{1,4}(\.\d{1,3})?$/;

interface Plan extends Omit<PlanDetails, 'refund'> {
  /** Empty when nothing is repaired. */
  readonly services: readonly WantedService[];
  readonly refund?: WantedRefund;
}

export interface WantedRefund extends Omit<MoneyBack, 'amountVnd'> {
  /** Absent when the store lost the ring or broke it: then all of it goes back. */
  readonly amountVnd?: bigint;
}

/** What belongs to one resolution is refused for the others: a mistake there costs money or a ring. */
export function readPlan(
  resolution: ClaimResolution,
  request: Pick<
    ClaimProposeRequest,
    | 'services'
    | 'days'
    | 'storeFault'
    | 'amountVnd'
    | 'sourcePaymentId'
    | 'notRepairable'
  >,
): Plan {
  const { services, days, amountVnd, sourcePaymentId, notRepairable } = request;
  if (resolution !== 'REPAIR' && services?.length) {
    throw refused('services', 'chỉ dùng khi sửa nhẫn');
  }
  if (resolution !== 'EXCHANGE' && days !== undefined) {
    throw refused('days', 'chỉ dùng khi làm lại nhẫn');
  }
  const isStoreFault = request.storeFault === true || undefined;
  if (isStoreFault && resolution !== 'EXCHANGE' && resolution !== 'REFUND') {
    throw refused('storeFault', 'chỉ dùng khi làm lại nhẫn hoặc hoàn tiền');
  }
  if (resolution !== 'REFUND') {
    const extra = Object.entries({ amountVnd, sourcePaymentId, notRepairable });
    const [field] = extra.find(([, value]) => value) ?? [];
    if (field) throw refused(field, 'chỉ dùng khi hoàn tiền');
  }
  switch (resolution) {
    case 'REPAIR':
      return { services: readServices(services) };
    case 'EXCHANGE':
      return {
        services: [],
        days: readDays(days),
        isStoreFault,
      };
    case 'REFUND':
      return {
        services: [],
        isStoreFault,
        refund: {
          amountVnd: isStoreFault
            ? requireNoAmount(amountVnd)
            : requirePositive(amountVnd),
          sourcePaymentId: sourcePaymentId
            ? requireUuid('sourcePaymentId', sourcePaymentId)
            : undefined,
          isNotRepairable: notRepairable === true && !isStoreFault,
        },
      };
    case 'RETURN_AS_IS':
      return { services: [] };
  }
}

function readDays(days: number | undefined): number {
  const { EXCHANGE_DAYS } = CLAIM_LIMITS;
  if (
    days === undefined ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > EXCHANGE_DAYS
  ) {
    throw refused(
      'days',
      `cần số ngày làm việc từ 1 đến ${EXCHANGE_DAYS} để làm lại nhẫn`,
    );
  }
  return days;
}

function requireNoAmount(value: string | undefined): undefined {
  if (value) {
    throw refused(
      'amountVnd',
      'không nhập khi là lỗi của cửa hàng: khách nhận lại toàn bộ giá nhẫn và phí sửa đã trả',
    );
  }
}

function requirePositive(value: string | undefined): bigint {
  const amountVnd = readAmount('amountVnd', value) ?? 0n;
  if (amountVnd <= 0n) {
    throw refused('amountVnd', 'cần có số tiền lớn hơn 0 khi hoàn tiền');
  }
  return amountVnd;
}

/** Prices are not here: they come from the price list and from Pricing. */
function readServices(
  services: readonly ProposedService[] | undefined,
): WantedService[] {
  if (!services?.length) {
    throw refused('services', 'cần ít nhất một dịch vụ khi sửa nhẫn');
  }
  if (services.length > CLAIM_LIMITS.SERVICES) {
    throw refused('services', `tối đa ${CLAIM_LIMITS.SERVICES} dịch vụ`);
  }
  const wanted = services.map(readService);
  if (new Set(wanted.map(({ serviceId }) => serviceId)).size < wanted.length) {
    throw refused(
      'services',
      'mỗi dịch vụ chỉ ghi một dòng, làm nhiều lần thì tăng số lượng',
    );
  }
  return wanted;
}

function readService(service: ProposedService, index: number): WantedService {
  const field = `services[${index}]`;
  return {
    serviceId: requireUuid(`${field}.serviceId`, service.serviceId),
    coverage: requireOneOf(
      `${field}.coverageType`,
      service.coverageType,
      CLAIM_COVERAGES,
    ),
    quantity: readQuantity(`${field}.quantity`, service.quantity ?? 1),
    note: readText(`${field}.note`, service.note),
    metalGrams: readGrams(`${field}.metalGrams`, service.metalGrams),
    stones: (service.stones ?? []).map(({ componentId, quantity }, stone) => ({
      componentId: requireUuid(
        `${field}.stones[${stone}].componentId`,
        componentId,
      ),
      // 0 is not on the wire.
      quantity: readQuantity(
        `${field}.stones[${stone}].quantity`,
        quantity ?? 0,
      ),
    })),
  };
}

function requireUuid(field: string, value: string): string {
  if (!isUUID(value)) throw refused(field, 'không hợp lệ');
  return value.toLowerCase();
}

function readQuantity(field: string, value: number): number {
  const { QUANTITY } = CLAIM_LIMITS;
  if (!Number.isInteger(value) || value < 1 || value > QUANTITY) {
    throw refused(field, `phải là số từ 1 đến ${QUANTITY}`);
  }
  return value;
}

function readGrams(
  field: string,
  value: string | undefined,
): string | undefined {
  if (!value) return undefined;
  const grams = GRAMS_PATTERN.test(value) ? Number(value) : 0;
  if (grams <= 0 || grams > CLAIM_LIMITS.METAL_GRAMS) {
    throw refused(
      field,
      `phải là số gram lớn hơn 0, tối đa ${CLAIM_LIMITS.METAL_GRAMS} và 3 chữ số thập phân`,
    );
  }
  return value;
}
