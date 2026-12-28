import { Inject, Injectable, Logger } from '@nestjs/common';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PLATFORM_SETTINGS_SERVICE_NAME,
  SETTINGS,
  parseSettingValue,
  type PlatformSettingsServiceClient,
  type Setting,
  type SettingKey,
  type SettingValues,
} from '@app/contracts';
import { EXPERIENCE_GRPC } from '../experience-grpc/experience-grpc.module';

/** The keys of `platform.settings` that Operations uses. */
const KEYS = ['delivery_cutoff_time', 'delivery_booking_days'] as const;
type OperationsSettings = Pick<SettingValues, (typeof KEYS)[number]>;

/**
 * Rules of the current delivery code that V3 has no setting for. They were settings before; the
 * Delivery step replaces the code that needs them.
 */
const FIXED = {
  DELIVERY_BOOKABLE_CAPACITY_RATIO: 0.85,
  DELIVERY_HOLD_HOURS: 24,
  DELIVERY_HOLD_REMINDER_HOURS: 12,
  ROUTE_DEPARTURE_TIME: '08:00',
  ROUTE_FIRST_STOP_MAX_MINUTES: 60,
  ROUTE_SERVICE_MINUTES_PER_STOP: 10,
  ROUTE_MAX_DURATION_HOURS: 8.5,
};

export type OperationsConfiguration = Readonly<typeof FIXED> & {
  readonly DELIVERY_BOOKING_CUTOFF_TIME: string;
  readonly DELIVERY_BOOKING_WINDOW_DAYS: number;
};

/** A successful read is reused for 60 seconds. */
export const CONFIGURATION_CACHE_MS = 60_000;
/** After a failed read the fallback is reused this long before Experience is asked again. */
export const CONFIGURATION_RETRY_MS = 10_000;
const READ_TIMEOUT_MS = 1_500;

const DEFAULTS: OperationsSettings = {
  delivery_cutoff_time: SETTINGS.delivery_cutoff_time.defaultValue,
  delivery_booking_days: SETTINGS.delivery_booking_days.defaultValue,
};

/**
 * The settings Operations uses, read from Experience and cached for 60 seconds. Experience being
 * down never blocks a booking or a trip: the last values read are used, and before the first
 * successful read the defaults (with a warning). Read the values once before a transaction and
 * pass them down; a change applies within 60 seconds to actions after it.
 */
@Injectable()
export class SystemConfigurationReader {
  private readonly logger = new Logger(SystemConfigurationReader.name);
  private cached?: { values: OperationsSettings; expiresAt: number };
  private lastKnown?: OperationsSettings;
  private inFlight?: Promise<OperationsSettings>;
  private warnedUnconfigured = false;

  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly experience: OutboundGrpcConnection,
  ) {}

  async get(): Promise<OperationsConfiguration> {
    const settings = await this.current();
    return {
      ...FIXED,
      DELIVERY_BOOKING_CUTOFF_TIME: settings.delivery_cutoff_time,
      DELIVERY_BOOKING_WINDOW_DAYS: settings.delivery_booking_days,
    };
  }

  private current(): Promise<OperationsSettings> {
    if (this.cached && Date.now() < this.cached.expiresAt)
      return Promise.resolve(this.cached.values);
    this.inFlight ??= this.refresh().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async refresh(): Promise<OperationsSettings> {
    if (!this.experience.isConfigured) {
      if (!this.warnedUnconfigured) {
        this.warnedUnconfigured = true;
        this.logger.warn(
          'Experience gRPC is not configured: Operations uses the default settings',
        );
      }
      return this.keep(DEFAULTS, CONFIGURATION_CACHE_MS);
    }
    try {
      const { items = [] } = await firstValueFrom(
        this.experience
          .service<PlatformSettingsServiceClient>(
            PLATFORM_SETTINGS_SERVICE_NAME,
          )
          .getSettings({ keys: [...KEYS] }, this.experience.metadata())
          .pipe(timeout(READ_TIMEOUT_MS)),
      );
      this.lastKnown = {
        delivery_cutoff_time: this.valueOf(items, 'delivery_cutoff_time'),
        delivery_booking_days: this.valueOf(items, 'delivery_booking_days'),
      };
      return this.keep(this.lastKnown, CONFIGURATION_CACHE_MS);
    } catch (error: unknown) {
      this.logger.warn(
        `Reading the settings from Experience failed; using the ${
          this.lastKnown ? 'last values read' : 'default values'
        }: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return this.keep(this.lastKnown ?? DEFAULTS, CONFIGURATION_RETRY_MS);
    }
  }

  /** The value sent by Experience; the previous one when it is missing or breaks its rule. */
  private valueOf<K extends keyof OperationsSettings & SettingKey>(
    items: readonly Setting[],
    key: K,
  ): OperationsSettings[K] {
    const json = items.find((item) => item.key === key)?.valueJson;
    let parsed: unknown;
    try {
      parsed = json === undefined ? undefined : JSON.parse(json);
    } catch {
      parsed = undefined;
    }
    const value = parseSettingValue(key, parsed);
    if (value !== undefined) return value;
    this.logger.warn(
      `Setting ${key} has no valid value; keeping the previous one`,
    );
    return (this.lastKnown ?? DEFAULTS)[key];
  }

  private keep(values: OperationsSettings, forMs: number): OperationsSettings {
    this.cached = { values, expiresAt: Date.now() + forMs };
    return values;
  }
}
