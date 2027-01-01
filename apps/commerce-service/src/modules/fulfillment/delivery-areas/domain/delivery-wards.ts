import type { ListDeliveryWardsResponse } from '@app/contracts';
import {
  HCM_PROVINCE,
  HCM_WARDS,
  HCM_WARDS_ATTRIBUTION,
  HCM_WARDS_DATA_VERSION,
} from './data/hcm-wards.data';

const WARD_IDS: ReadonlySet<string> = new Set(
  HCM_WARDS.map(({ code }) => code),
);

export const DELIVERY_WARDS: ListDeliveryWardsResponse = {
  provinceCode: HCM_PROVINCE.code,
  province: HCM_PROVINCE.nameWithType,
  version: HCM_WARDS_DATA_VERSION,
  attribution: HCM_WARDS_ATTRIBUTION,
  wards: [...HCM_WARDS]
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
    .map(({ code, name, nameWithType, type }) => ({
      code,
      name,
      nameWithType,
      type,
    })),
};

export function isDeliveryWard(id: string): boolean {
  return WARD_IDS.has(id);
}
