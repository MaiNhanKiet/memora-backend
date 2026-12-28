import { ConflictException } from '@nestjs/common';
import type { ListDeliveryWardsResponse } from '@app/contracts';
import {
  HCM_PROVINCE,
  HCM_WARDS,
  HCM_WARDS_ATTRIBUTION,
  HCM_WARDS_DATA_VERSION,
} from '../domain/data/hcm-wards.data';

export const DELIVERY_PROVINCE_CODE = HCM_PROVINCE.code;
export const DELIVERY_PROVINCE_NAME = HCM_PROVINCE.nameWithType;

const WARD_CODES: ReadonlySet<string> = new Set(
  HCM_WARDS.map(({ code }) => code),
);

const SORTED_WARDS = [...HCM_WARDS]
  .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  .map(({ code, name, nameWithType, type }) => ({
    code,
    name,
    nameWithType,
    type,
  }));

export function listDeliveryWards(): ListDeliveryWardsResponse {
  return {
    provinceCode: HCM_PROVINCE.code,
    province: HCM_PROVINCE.nameWithType,
    version: HCM_WARDS_DATA_VERSION,
    attribution: HCM_WARDS_ATTRIBUTION,
    wards: SORTED_WARDS,
  };
}

export function isDeliveryWardCode(code: string): boolean {
  return WARD_CODES.has(code);
}

/** A ward code, when given, must belong to the served Ho Chi Minh City catalog. */
export function assertDeliveryWardServed(wardCode: string | undefined): void {
  if (wardCode !== undefined && !isDeliveryWardCode(wardCode)) {
    throw new ConflictException('DELIVERY_WARD_NOT_SERVED');
  }
}
