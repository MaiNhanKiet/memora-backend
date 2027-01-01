import type { ArgumentsHost } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import { throwError } from 'rxjs';
import { HttpExceptionFilter } from '@app/common';
import { PUBLIC_SERVER_ERROR_MESSAGES } from '../../../config/public-server-errors';
import { PlatformAssetGrpcClient } from './platform-asset-grpc.client';

const REQUEST = {
  actor: { userId: '11111111-1111-4111-8111-111111111111' },
  assetId: '22222222-2222-4222-8222-222222222222',
};

/** What the HTTP client reads after Experience failed with this gRPC error. */
async function answer(code: status, details: string) {
  const client = new PlatformAssetGrpcClient(
    {
      getService: () => ({
        getAssetUrl: () => throwError(() => ({ code, details })),
      }),
    } as unknown as ClientGrpc,
    { get: () => 'secret' } as unknown as ConfigService,
  );
  client.onModuleInit();
  const error: unknown = await client.getUrl(REQUEST).catch((e: unknown) => e);

  const json = jest.fn();
  const response = { headersSent: false, status: () => ({ json }) };
  new HttpExceptionFilter({
    publicServerErrorMessages: PUBLIC_SERVER_ERROR_MESSAGES,
  }).catch(error, {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ url: '/assets', headers: {} }),
    }),
  } as unknown as ArgumentsHost);
  return json.mock.calls[0] as unknown[];
}

describe('PlatformAssetGrpcClient', () => {
  it('tells the client that file storage is off', async () => {
    expect(
      await answer(status.UNAVAILABLE, 'ASSET_STORAGE_UNAVAILABLE'),
    ).toEqual([
      expect.objectContaining({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'ASSET_STORAGE_UNAVAILABLE',
      }),
    ]);
  });

  it('keeps every other server error masked', async () => {
    expect(
      await answer(status.UNAVAILABLE, 'connect ECONNREFUSED 10.0.0.5:50054'),
    ).toEqual([
      expect.objectContaining({
        statusCode: 503,
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      }),
    ]);
  });

  it('passes the reason of a 4xx', async () => {
    expect(await answer(status.NOT_FOUND, 'ASSET_NOT_FOUND')).toEqual([
      expect.objectContaining({ statusCode: 404, message: 'ASSET_NOT_FOUND' }),
    ]);
  });
});
