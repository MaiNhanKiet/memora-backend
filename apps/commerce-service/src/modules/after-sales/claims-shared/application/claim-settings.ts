import { Injectable } from '@nestjs/common';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import type { ClaimDays } from '../domain/claim-decisions';

/** Read before a claim is locked. 503 `SETTINGS_UNAVAILABLE` without an answer. */
@Injectable()
export class ClaimSettings {
  constructor(private readonly settings: PlatformSettings) {}

  async days(): Promise<ClaimDays> {
    const [{ decision, inspection }, holidays] = await Promise.all([
      this.settings.get('claim_sla_days'),
      this.holidays(),
    ]);
    return { decision, inspection, holidays };
  }

  holidays(): Promise<readonly string[]> {
    return this.settings.get('store_holidays');
  }

  pickupCodeDays(): Promise<number> {
    return this.settings.get('claim_pickup_qr_days');
  }

  directReturnDays(): Promise<number> {
    return this.settings.get('direct_return_days');
  }

  serviceWarrantyDays(): Promise<number> {
    return this.settings.get('service_warranty_days');
  }
}
