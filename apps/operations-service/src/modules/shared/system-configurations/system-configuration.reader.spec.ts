import { Logger } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import type { GetSettingsResponse } from '@app/contracts';
import {
  CONFIGURATION_CACHE_MS,
  CONFIGURATION_RETRY_MS,
  SystemConfigurationReader,
} from './system-configuration.reader';

function setup(options: { configured?: boolean } = {}) {
  const getSettings = jest.fn();
  const experience = {
    isConfigured: options.configured ?? true,
    service: jest.fn(() => ({ getSettings })),
    metadata: jest.fn(() => ({})),
  } as unknown as OutboundGrpcConnection;
  return { reader: new SystemConfigurationReader(experience), getSettings };
}

function items(values: Record<string, unknown>): GetSettingsResponse {
  return {
    items: Object.entries(values).map(([key, value]) => ({
      key,
      valueJson: JSON.stringify(value),
    })),
  };
}

const V3 = { delivery_cutoff_time: '15:30', delivery_booking_days: 14 };

describe('SystemConfigurationReader', () => {
  let now: number;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    now = Date.parse('2026-12-27T08:00:00.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('uses the V3 settings and caches them for 60 seconds', async () => {
    const { reader, getSettings } = setup();
    getSettings.mockReturnValue(of(items(V3)));
    await expect(reader.get()).resolves.toEqual({
      DELIVERY_BOOKING_CUTOFF_TIME: '15:30',
      DELIVERY_BOOKING_WINDOW_DAYS: 14,
      DELIVERY_BOOKABLE_CAPACITY_RATIO: 0.85,
      DELIVERY_HOLD_HOURS: 24,
      DELIVERY_HOLD_REMINDER_HOURS: 12,
      ROUTE_DEPARTURE_TIME: '08:00',
      ROUTE_FIRST_STOP_MAX_MINUTES: 60,
      ROUTE_SERVICE_MINUTES_PER_STOP: 10,
      ROUTE_MAX_DURATION_HOURS: 8.5,
    });
    expect(getSettings).toHaveBeenCalledWith(
      { keys: ['delivery_cutoff_time', 'delivery_booking_days'] },
      {},
    );

    now += CONFIGURATION_CACHE_MS - 1;
    await reader.get();
    expect(getSettings).toHaveBeenCalledTimes(1);

    now += 1;
    getSettings.mockReturnValue(
      of(items({ ...V3, delivery_booking_days: 20 })),
    );
    expect((await reader.get()).DELIVERY_BOOKING_WINDOW_DAYS).toBe(20);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the last values read while Experience is down', async () => {
    const { reader, getSettings } = setup();
    getSettings.mockReturnValue(of(items(V3)));
    await reader.get();

    now += CONFIGURATION_CACHE_MS;
    getSettings.mockReturnValue(throwError(() => new Error('UNAVAILABLE')));
    expect((await reader.get()).DELIVERY_BOOKING_WINDOW_DAYS).toBe(14);

    // The fallback is reused briefly, then Experience is asked again.
    now += CONFIGURATION_RETRY_MS - 1;
    await reader.get();
    expect(getSettings).toHaveBeenCalledTimes(2);
    now += 1;
    await reader.get();
    expect(getSettings).toHaveBeenCalledTimes(3);
  });

  it('uses the defaults before the first successful read', async () => {
    const { reader, getSettings } = setup();
    getSettings.mockReturnValue(
      throwError(() => new Error('DEADLINE_EXCEEDED')),
    );
    await expect(reader.get()).resolves.toMatchObject({
      DELIVERY_BOOKING_CUTOFF_TIME: '16:00',
      DELIVERY_BOOKING_WINDOW_DAYS: 30,
    });
    expect(warn).toHaveBeenCalled();
  });

  it('uses the defaults without calling Experience when it is not configured', async () => {
    const { reader, getSettings } = setup({ configured: false });
    expect((await reader.get()).DELIVERY_BOOKING_WINDOW_DAYS).toBe(30);
    expect(getSettings).not.toHaveBeenCalled();
  });

  it.each([
    { delivery_booking_days: 999 },
    { delivery_booking_days: undefined },
  ])('keeps the previous value when Experience sends %j', async (wrong) => {
    const { reader, getSettings } = setup();
    getSettings.mockReturnValue(of(items(V3)));
    await reader.get();
    now += CONFIGURATION_CACHE_MS;
    getSettings.mockReturnValue(
      of(items({ delivery_cutoff_time: '14:00', ...wrong })),
    );
    await expect(reader.get()).resolves.toMatchObject({
      DELIVERY_BOOKING_CUTOFF_TIME: '14:00',
      DELIVERY_BOOKING_WINDOW_DAYS: 14,
    });
  });

  it('shares one Experience call between concurrent readers', async () => {
    const { reader, getSettings } = setup();
    getSettings.mockReturnValue(of(items(V3)));
    await Promise.all([reader.get(), reader.get(), reader.get()]);
    expect(getSettings).toHaveBeenCalledTimes(1);
  });
});
