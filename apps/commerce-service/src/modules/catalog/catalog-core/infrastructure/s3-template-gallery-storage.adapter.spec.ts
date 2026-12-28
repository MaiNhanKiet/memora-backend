import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { commerceConfig } from '@app/config';
import {
  CATALOG_STORAGE_CONFIG,
  S3TemplateGalleryStorageAdapter,
} from './s3-template-gallery-storage.adapter';

const credentials = {
  bucket: 'memora-catalog',
  accessKeyId: 'test-key',
  secretAccessKey: 'test-secret',
};

function adapterFor(endpoint: string, publicEndpoint: string) {
  const config = {
    get: (key: string) =>
      key === CATALOG_STORAGE_CONFIG
        ? { ...credentials, endpoint, publicEndpoint }
        : undefined,
  } as unknown as ConfigService;
  return new S3TemplateGalleryStorageAdapter(config);
}

describe('S3TemplateGalleryStorageAdapter endpoints', () => {
  afterEach(() => jest.restoreAllMocks());

  it('signs browser uploads for the public endpoint', async () => {
    const adapter = adapterFor(
      'http://garage:3900',
      'https://storage.memora.style',
    );
    const url = new URL(
      await adapter.presignUpload({
        key: 'templates/t/gallery/a.png',
        contentType: 'image/png',
        sizeBytes: 10,
        expiresInSeconds: 60,
      }),
    );
    expect(url.origin).toBe('https://storage.memora.style');
    expect(url.pathname).toBe('/memora-catalog/templates/t/gallery/a.png');
    adapter.onModuleDestroy();
  });

  it('checks uploaded objects through the internal endpoint', async () => {
    const adapter = adapterFor(
      'http://garage:3900',
      'https://storage.memora.style',
    );
    const send = jest.spyOn(S3Client.prototype, 'send').mockResolvedValue({
      ContentType: 'image/png',
      ContentLength: 10,
    } as never);
    await expect(
      adapter.headObject('templates/t/gallery/a.png'),
    ).resolves.toEqual({ contentType: 'image/png', sizeBytes: 10 });
    expect(send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
    const endpoint = await (
      send.mock.contexts[0] as S3Client
    ).config.endpoint?.();
    expect(`${endpoint?.protocol}//${endpoint?.hostname}`).toBe(
      'http://garage',
    );
    adapter.onModuleDestroy();
  });
});

describe('S3TemplateGalleryStorageAdapter storage errors', () => {
  afterEach(() => jest.restoreAllMocks());

  it('maps a missing object to undefined and any other failure to 503 STORAGE_UNREACHABLE', async () => {
    const adapter = adapterFor('http://garage:3900', 'http://garage:3900');
    // send() is overloaded; a plain mock is enough to script its failures.
    const send = jest.spyOn(S3Client.prototype, 'send') as unknown as jest.Mock;
    send.mockRejectedValueOnce(
      Object.assign(new Error('NotFound'), { name: 'NotFound' }),
    );
    await expect(adapter.headObject('k')).resolves.toBeUndefined();

    send.mockRejectedValueOnce(
      Object.assign(new Error('Forbidden'), {
        name: 'Unknown',
        $metadata: { httpStatusCode: 403 },
      }),
    );
    await expect(adapter.headObject('k')).rejects.toThrow(
      new ServiceUnavailableException('STORAGE_UNREACHABLE'),
    );

    send.mockRejectedValueOnce(new Error('timeout'));
    await expect(adapter.readRange('k', 0, 15)).rejects.toThrow(
      new ServiceUnavailableException('STORAGE_UNREACHABLE'),
    );
    adapter.onModuleDestroy();
  });
});

describe('commerce catalog storage config', () => {
  const keys = [
    'NODE_ENV',
    'COMMERCE_GRPC_URL',
    'COMMERCE_CATALOG_STORAGE_ENDPOINT',
    'COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT',
    'COMMERCE_CATALOG_STORAGE_BUCKET',
    'COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID',
    'COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY',
  ] as const;
  const saved = { ...process.env };

  beforeEach(() => {
    // Outside development the OPERATIONS_* storage, MQTT and worker settings are required too.
    process.env.NODE_ENV = 'development';
    process.env.COMMERCE_GRPC_URL ??= '127.0.0.1:50052';
    process.env.COMMERCE_DATABASE_URL ??=
      'postgresql://user:pass@localhost:5432/memora';
    process.env.COMMERCE_INTERNAL_GRPC_SECRET ??=
      'test-internal-grpc-secret-0123456789';
    process.env.COMMERCE_CATALOG_STORAGE_ENDPOINT = 'http://garage:3900';
    process.env.COMMERCE_CATALOG_STORAGE_BUCKET = credentials.bucket;
    process.env.COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID =
      credentials.accessKeyId;
    process.env.COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY =
      credentials.secretAccessKey;
    delete process.env.COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT;
  });

  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('defaults the public endpoint to the storage endpoint', () => {
    expect(commerceConfig().catalogStorage?.publicEndpoint).toBe(
      'http://garage:3900',
    );
  });

  it('reads a separate public endpoint', () => {
    process.env.COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT =
      'https://storage.memora.style';
    expect(commerceConfig().catalogStorage).toMatchObject({
      endpoint: 'http://garage:3900',
      publicEndpoint: 'https://storage.memora.style',
    });
  });
});
