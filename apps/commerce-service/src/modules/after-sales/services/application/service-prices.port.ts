import type { CareServiceType } from '@app/contracts';

export const SERVICE_PRICES = Symbol('SERVICE_PRICES');

export interface PricedService {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: CareServiceType;
  readonly priceVnd?: bigint;
  readonly durationDays: number;
  readonly priceNote?: string;
  readonly isActive: boolean;
}

export type NewService = Omit<PricedService, 'id'>;

/** Absent fields stay. An empty note removes it. */
export interface ServiceUpdate {
  readonly name?: string;
  readonly priceVnd?: bigint;
  readonly durationDays?: number;
  readonly priceNote?: string;
  readonly isActive?: boolean;
}

export interface ServicePrices {
  list(filter: { readonly isActive?: boolean }): Promise<PricedService[]>;
  /** Refused with CODE_TAKEN. */
  create(service: NewService, actorUserId: string): Promise<PricedService>;
  /** `check` sees the service under its lock and what it would become. */
  update(
    serviceId: string,
    update: ServiceUpdate,
    actorUserId: string,
    check: (before: PricedService, after: PricedService) => void,
  ): Promise<PricedService>;
}
