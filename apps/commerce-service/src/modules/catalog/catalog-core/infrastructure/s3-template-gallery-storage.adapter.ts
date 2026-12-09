import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { commerceConfig } from '@app/config';
import type {
  GalleryObjectInfo,
  TemplateGalleryStorage,
} from '../application/template-gallery-storage';

export const CATALOG_STORAGE_CONFIG = 'commerce.catalogStorage';
const HEAD_TIMEOUT_MS = 5_000;
const READ_TIMEOUT_MS = 15_000;

type CatalogStorageConfig = NonNullable<
  ReturnType<typeof commerceConfig>['catalogStorage']
>;

@Injectable()
export class S3TemplateGalleryStorageAdapter
  implements TemplateGalleryStorage, OnModuleDestroy
{
  private readonly bucket?: string;
  private readonly client?: S3Client;

  constructor(config: ConfigService) {
    const storage = config.get<CatalogStorageConfig>(CATALOG_STORAGE_CONFIG);
    if (storage) {
      this.bucket = storage.bucket;
      this.client = new S3Client({
        region: 'garage',
        endpoint: storage.endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: storage.accessKeyId,
          secretAccessKey: storage.secretAccessKey,
        },
        requestChecksumCalculation: 'WHEN_REQUIRED',
      });
    }
  }

  get isConfigured(): boolean {
    return this.client !== undefined;
  }

  async presignUpload(input: {
    key: string;
    contentType: string;
    sizeBytes: number;
    expiresInSeconds: number;
  }): Promise<string> {
    return getSignedUrl(
      this.requireClient(),
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        ContentType: input.contentType,
        ContentLength: input.sizeBytes,
      }),
      {
        expiresIn: input.expiresInSeconds,
        signableHeaders: new Set(['content-type', 'content-length']),
      },
    );
  }

  async headObject(key: string): Promise<GalleryObjectInfo | undefined> {
    try {
      const head = await this.requireClient().send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
        { abortSignal: AbortSignal.timeout(HEAD_TIMEOUT_MS) },
      );
      return { contentType: head.ContentType, sizeBytes: head.ContentLength };
    } catch (error: unknown) {
      const e = error as {
        name?: string;
        $metadata?: { httpStatusCode?: number };
      };
      if (e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404) {
        return undefined;
      }
      throw error;
    }
  }

  async readRange(
    key: string,
    start: number,
    endInclusive: number,
  ): Promise<Uint8Array> {
    const object = await this.requireClient().send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Range: `bytes=${start}-${endInclusive}`,
      }),
      { abortSignal: AbortSignal.timeout(READ_TIMEOUT_MS) },
    );
    if (!object.Body) return new Uint8Array();
    return object.Body.transformToByteArray();
  }

  onModuleDestroy(): void {
    this.client?.destroy();
  }

  private requireClient(): S3Client {
    if (!this.client)
      throw new Error('Commerce catalog storage is not configured');
    return this.client;
  }
}
