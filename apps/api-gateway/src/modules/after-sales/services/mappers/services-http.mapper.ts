import { toSafeInt64 } from '@app/common';
import type { CareService } from '@app/contracts';
import type {
  CareServiceDto,
  ManagedCareServiceDto,
} from '../dto/services.dto';

export function toCareServiceDto(service: CareService): CareServiceDto {
  return {
    serviceId: service.serviceId,
    code: service.code,
    name: service.name,
    serviceType: service.serviceType,
    priceVnd: service.priceVnd ? toSafeInt64(service.priceVnd) : null,
    durationDays: service.durationDays ?? 0,
    priceNote: service.priceNote ?? null,
  };
}

export function toManagedCareServiceDto(
  service: CareService,
): ManagedCareServiceDto {
  return { ...toCareServiceDto(service), active: service.active ?? false };
}
