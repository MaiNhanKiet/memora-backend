import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_CONFIGURATION_SERVICE_NAME,
  SYSTEM_CONFIGURATION_DEFAULTS,
  isSystemConfigurationKey,
  normalizeSystemConfigurationValue,
  type PlatformConfigurationServiceClient,
  type SystemConfiguration,
  type SystemConfigurationValues,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from '../experience-grpc/experience-grpc.module';

/** The central configuration keys Operations uses (plan A1; the audit retention is Experience's). */
export const OPERATIONS_CONFIGURATION_KEYS = [
  'DELIVERY_BOOKABLE_CAPACITY_RATIO',
  'REDELIVERY_FEE_VND',
  'DELIVERY_BOOKING_CUTOFF_TIME',
  'DELIVERY_HOLD_HOURS',
  'DELIVERY_HOLD_REMINDER_HOURS',
  'DELIVERY_BOOKING_WINDOW_DAYS',
  'ROUTE_DEPARTURE_TIME',
  'ROUTE_FIRST_STOP_MAX_MINUTES',
  'ROUTE_SERVICE_MINUTES_PER_STOP',
  'ROUTE_MAX_DURATION_HOURS',
  'MANAGER_ALERT_EMAIL',
] as const;
export type OperationsConfigurationKey =
  (typeof OPERATIONS_CONFIGURATION_KEYS)[number];
export type OperationsConfiguration = Pick<
  SystemConfigurationValues,
  OperationsConfigurationKey
>;

/** A successful read is reused for 60 seconds (plan A4). */
export const CONFIGURATION_CACHE_MS = 60_000;
/** After a failed read the fallback is reused this long before Experience is asked again. */
export const CONFIGURATION_RETRY_MS = 10_000;
const READ_TIMEOUT_MS = 1_500;

function defaults(): OperationsConfiguration {
  const values: Partial<Record<OperationsConfigurationKey, number | string>> =
    {};
  for (const key of OPERATIONS_CONFIGURATION_KEYS)
    values[key] = SYSTEM_CONFIGURATION_DEFAULTS[key];
  return values as OperationsConfiguration;
}

/**
 * Plan A4: the central configuration values (Experience platform.system_configurations) used by
 * Operations, read with GetSystemConfigurations and cached for 60 seconds. Experience being down
 * never blocks a booking, trip or redelivery: the last values read are used, and before the first
 * successful read the registry defaults (with a warning). Read the values once before a
 * transaction and pass them down; a change applies within 60 seconds to actions after it.
 */
@Injectable()
export class SystemConfigurationReader {
  private readonly logger = new Logger(SystemConfigurationReader.name);
  private cached?: { values: OperationsConfiguration; expiresAt: number };
  private lastKnown?: OperationsConfiguration;
  private inFlight?: Promise<OperationsConfiguration>;
  private warnedUnconfigured = false;

  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly experience: OutboundGrpcConnection,
    private readonly config: ConfigService,
  ) {}

  get(): Promise<OperationsConfiguration> {
    if (this.cached && Date.now() < this.cached.expiresAt)
      return Promise.resolve(this.cached.values);
    this.inFlight ??= this.refresh().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  /**
   * Recipient of the Manager alerts: MANAGER_ALERT_EMAIL when set, otherwise the server setting
   * OPERATIONS_PICKUP_MANAGER_EMAIL; undefined when neither is set.
   */
  async managerAlertEmail(): Promise<string | undefined> {
    const configured = (await this.get()).MANAGER_ALERT_EMAIL;
    if (configured !== '') return configured;
    const fallback = this.config.get<string>('operations.pickupManagerEmail');
    return fallback === undefined || fallback === '' ? undefined : fallback;
  }

  private async refresh(): Promise<OperationsConfiguration> {
    if (!this.experience.isConfigured) {
      if (!this.warnedUnconfigured) {
        this.warnedUnconfigured = true;
        this.logger.warn(
          'Experience gRPC is not configured: Operations uses the default system configurations',
        );
      }
      return this.keep(defaults(), CONFIGURATION_CACHE_MS);
    }
    try {
      const response = await firstValueFrom(
        this.experience
          .service<PlatformConfigurationServiceClient>(
            PLATFORM_CONFIGURATION_SERVICE_NAME,
          )
          .getSystemConfigurations(
            { keys: [...OPERATIONS_CONFIGURATION_KEYS] },
            this.experience.metadata(),
          )
          .pipe(timeout(READ_TIMEOUT_MS)),
      );
      const values = this.merge(response.items ?? []);
      this.lastKnown = values;
      return this.keep(values, CONFIGURATION_CACHE_MS);
    } catch (error: unknown) {
      this.logger.warn(
        `Reading the system configurations from Experience failed; using the ${
          this.lastKnown ? 'last values read' : 'default values'
        }: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return this.keep(this.lastKnown ?? defaults(), CONFIGURATION_RETRY_MS);
    }
  }

  /** Stored values over the fallback (last values read, else defaults); a bad value is skipped. */
  private merge(
    items: readonly SystemConfiguration[],
  ): OperationsConfiguration {
    const values: Record<string, number | string> = {
      ...(this.lastKnown ?? defaults()),
    };
    const stored = new Set<string>();
    for (const item of items) {
      if (
        !isSystemConfigurationKey(item.key) ||
        !(OPERATIONS_CONFIGURATION_KEYS as readonly string[]).includes(item.key)
      )
        continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(item.valueJson ?? '');
      } catch {
        parsed = undefined;
      }
      const value = normalizeSystemConfigurationValue(item.key, parsed);
      if (value === undefined) {
        this.logger.warn(
          `System configuration ${item.key} holds an invalid value; keeping the previous one`,
        );
        continue;
      }
      values[item.key] = value;
      stored.add(item.key);
    }
    // A key with no stored row (migration not applied) uses its default.
    for (const key of OPERATIONS_CONFIGURATION_KEYS)
      if (!stored.has(key) && !items.some((item) => item.key === key))
        values[key] = SYSTEM_CONFIGURATION_DEFAULTS[key];
    return values as OperationsConfiguration;
  }

  private keep(
    values: OperationsConfiguration,
    forMs: number,
  ): OperationsConfiguration {
    this.cached = { values, expiresAt: Date.now() + forMs };
    return values;
  }
}
