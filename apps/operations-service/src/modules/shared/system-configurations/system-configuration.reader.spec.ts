import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import type { SystemConfiguration } from '@app/contracts';
import {
  CONFIGURATION_CACHE_MS,
  CONFIGURATION_RETRY_MS,
  SystemConfigurationReader,
} from './system-configuration.reader';

function setup(options: { configured?: boolean; envEmail?: string } = {}) {
  const getSystemConfigurations = jest.fn();
  const experience = {
    isConfigured: options.configured ?? true,
    service: jest.fn(() => ({ getSystemConfigurations })),
    metadata: jest.fn(() => ({})),
  } as unknown as OutboundGrpcConnection;
  const config = {
    get: jest.fn((key: string) =>
      key === 'operations.pickupManagerEmail' ? options.envEmail : undefined,
    ),
  } as unknown as ConfigService;
  return {
    reader: new SystemConfigurationReader(experience, config),
    getSystemConfigurations,
  };
}

function items(values: Record<string, unknown>): {
  items: SystemConfiguration[];
} {
  return {
    items: Object.entries(values).map(([key, value]) => ({
      key,
      valueJson: JSON.stringify(value),
      version: 2,
    })),
  };
}

describe('SystemConfigurationReader (plan A4)', () => {
  let now: number;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    now = Date.parse('2026-12-10T08:00:00.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('uses the stored values and caches them for 60 seconds', async () => {
    const { reader, getSystemConfigurations } = setup();
    getSystemConfigurations.mockReturnValue(
      of(items({ DELIVERY_HOLD_HOURS: 12, ROUTE_DEPARTURE_TIME: '07:30' })),
    );

    const first = await reader.get();
    expect(first.DELIVERY_HOLD_HOURS).toBe(12);
    expect(first.ROUTE_DEPARTURE_TIME).toBe('07:30');
    // Keys without a stored row keep the registry default.
    expect(first.DELIVERY_BOOKABLE_CAPACITY_RATIO).toBe(0.85);
    expect(getSystemConfigurations).toHaveBeenCalledWith(
      { keys: expect.arrayContaining(['DELIVERY_HOLD_HOURS']) as string[] },
      {},
    );

    now += CONFIGURATION_CACHE_MS - 1;
    await reader.get();
    expect(getSystemConfigurations).toHaveBeenCalledTimes(1);

    now += 1;
    getSystemConfigurations.mockReturnValue(
      of(items({ DELIVERY_HOLD_HOURS: 20 })),
    );
    expect((await reader.get()).DELIVERY_HOLD_HOURS).toBe(20);
    expect(getSystemConfigurations).toHaveBeenCalledTimes(2);
  });

  it('keeps the last values read while Experience is down', async () => {
    const { reader, getSystemConfigurations } = setup();
    getSystemConfigurations.mockReturnValue(
      of(items({ REDELIVERY_FEE_VND: 45000 })),
    );
    await reader.get();

    now += CONFIGURATION_CACHE_MS;
    getSystemConfigurations.mockReturnValue(
      throwError(() => new Error('UNAVAILABLE')),
    );
    expect((await reader.get()).REDELIVERY_FEE_VND).toBe(45000);

    // The fallback is reused briefly, then Experience is asked again.
    now += CONFIGURATION_RETRY_MS - 1;
    await reader.get();
    expect(getSystemConfigurations).toHaveBeenCalledTimes(2);
    now += 1;
    await reader.get();
    expect(getSystemConfigurations).toHaveBeenCalledTimes(3);
  });

  it('uses the registry defaults before the first successful read', async () => {
    const { reader, getSystemConfigurations } = setup();
    getSystemConfigurations.mockReturnValue(
      throwError(() => new Error('DEADLINE_EXCEEDED')),
    );
    const values = await reader.get();
    expect(values).toMatchObject({
      DELIVERY_BOOKABLE_CAPACITY_RATIO: 0.85,
      REDELIVERY_FEE_VND: 30000,
      DELIVERY_BOOKING_CUTOFF_TIME: '15:00',
      DELIVERY_HOLD_HOURS: 24,
      DELIVERY_HOLD_REMINDER_HOURS: 12,
      DELIVERY_BOOKING_WINDOW_DAYS: 30,
      ROUTE_DEPARTURE_TIME: '08:00',
      ROUTE_FIRST_STOP_MAX_MINUTES: 60,
      ROUTE_SERVICE_MINUTES_PER_STOP: 10,
      ROUTE_MAX_DURATION_HOURS: 8.5,
      MANAGER_ALERT_EMAIL: '',
    });
    expect(warn).toHaveBeenCalled();
  });

  it('uses the defaults without calling Experience when it is not configured', async () => {
    const { reader, getSystemConfigurations } = setup({ configured: false });
    expect((await reader.get()).DELIVERY_BOOKING_WINDOW_DAYS).toBe(30);
    expect(getSystemConfigurations).not.toHaveBeenCalled();
  });

  it('skips an invalid stored value and keeps the previous one', async () => {
    const { reader, getSystemConfigurations } = setup();
    getSystemConfigurations.mockReturnValue(
      of(items({ DELIVERY_BOOKING_WINDOW_DAYS: 14 })),
    );
    await reader.get();
    now += CONFIGURATION_CACHE_MS;
    getSystemConfigurations.mockReturnValue(
      of(items({ DELIVERY_BOOKING_WINDOW_DAYS: 999 })),
    );
    expect((await reader.get()).DELIVERY_BOOKING_WINDOW_DAYS).toBe(14);
  });

  it('shares one Experience call between concurrent readers', async () => {
    const { reader, getSystemConfigurations } = setup();
    getSystemConfigurations.mockReturnValue(of(items({})));
    await Promise.all([reader.get(), reader.get(), reader.get()]);
    expect(getSystemConfigurations).toHaveBeenCalledTimes(1);
  });

  describe('managerAlertEmail', () => {
    it('prefers MANAGER_ALERT_EMAIL', async () => {
      const { reader, getSystemConfigurations } = setup({
        envEmail: 'env@memora.vn',
      });
      getSystemConfigurations.mockReturnValue(
        of(items({ MANAGER_ALERT_EMAIL: 'ops@memora.vn' })),
      );
      await expect(reader.managerAlertEmail()).resolves.toBe('ops@memora.vn');
    });

    it('falls back to OPERATIONS_PICKUP_MANAGER_EMAIL when empty', async () => {
      const { reader, getSystemConfigurations } = setup({
        envEmail: 'env@memora.vn',
      });
      getSystemConfigurations.mockReturnValue(
        of(items({ MANAGER_ALERT_EMAIL: '' })),
      );
      await expect(reader.managerAlertEmail()).resolves.toBe('env@memora.vn');
    });

    it('is undefined when neither is set', async () => {
      const { reader, getSystemConfigurations } = setup();
      getSystemConfigurations.mockReturnValue(of(items({})));
      await expect(reader.managerAlertEmail()).resolves.toBeUndefined();
    });
  });
});
