import { isUUID } from 'class-validator';
import {
  CLAIM_COVERAGES,
  CLAIM_LIMITS,
  type ProposedService,
} from '@app/contracts';
import {
  readText,
  refused,
  requireOneOf,
} from '../../claims-shared/application/claim-input';
import type { WantedService } from '../../claims-shared/domain/price-proposal';

/** Grams with at most 3 decimals. */
const GRAMS_PATTERN = /^\d{1,4}(\.\d{1,3})?$/;

/** Prices are not here: they come from the price list and from Pricing. */
export function readServices(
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
