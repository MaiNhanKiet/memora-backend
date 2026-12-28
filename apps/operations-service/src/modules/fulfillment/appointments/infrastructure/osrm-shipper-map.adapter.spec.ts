import type { ConfigService } from '@nestjs/config';
import type { SystemConfigurationReader } from '../../../shared/system-configurations/system-configuration.reader';
import { OsrmDeliveryFeasibility } from './osrm-delivery-feasibility.adapter';

/** SHIP-MAP: Store profile from env and the cached OSRM route of a trip. */
describe('OsrmDeliveryFeasibility store and route', () => {
  const base: Record<string, unknown> = {
    'operations.deliveryRouting.osrmBaseUrl': 'http://osrm:5000',
    'operations.deliveryRouting.storeLatitude': 10.8412,
    'operations.deliveryRouting.storeLongitude': 106.8099,
    'operations.deliveryRouting.storeName': 'MEMORA Store',
    'operations.deliveryRouting.storeAddress': '7 Đ. D1, Tăng Nhơn Phú',
  };
  const adapterWith = (values: Record<string, unknown>) =>
    new OsrmDeliveryFeasibility(
      { get: (key: string) => values[key] } as unknown as ConfigService,
      {} as SystemConfigurationReader,
    );
  const pin = { latitude: 10.7736, longitude: 106.7005 };

  afterEach(() => jest.restoreAllMocks());

  it('builds the Store from env, phone only when set, none without a name', () => {
    expect(adapterWith(base).store()).toEqual({
      name: 'MEMORA Store',
      address: '7 Đ. D1, Tăng Nhơn Phú',
      latitude: 10.8412,
      longitude: 106.8099,
    });
    expect(
      adapterWith({
        ...base,
        'operations.deliveryRouting.storePhone': '0900000000',
      }).store(),
    ).toMatchObject({ phone: '0900000000' });
    expect(
      adapterWith({
        ...base,
        'operations.deliveryRouting.storeName': undefined,
      }).store(),
    ).toBeUndefined();
  });

  it('asks OSRM once per cache key for Store -> points -> Store', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'Ok',
          routes: [{ geometry: 'abc', distance: 43312.4, duration: 2875.6 }],
        }),
        { status: 200 },
      ),
    );
    const adapter = adapterWith(base);
    await expect(adapter.route('trip:3', [pin])).resolves.toEqual({
      polyline: 'abc',
      distanceMeters: 43312,
      durationSeconds: 2876,
    });
    await adapter.route('trip:3', [pin]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = (fetchMock.mock.calls[0][0] as URL).toString();
    expect(url).toContain(
      'route/v1/driving/106.8099,10.8412;106.7005,10.7736;106.8099,10.8412',
    );
    expect(url).toContain('overview=full');
  });

  it('answers undefined, never throws, when OSRM fails or is not configured', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('down'));
    await expect(
      adapterWith(base).route('t:1', [pin]),
    ).resolves.toBeUndefined();
    await expect(
      adapterWith({
        ...base,
        'operations.deliveryRouting.osrmBaseUrl': undefined,
      }).route('t:2', [pin]),
    ).resolves.toBeUndefined();
  });
});
