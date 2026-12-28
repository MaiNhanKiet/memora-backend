import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { commerceConfig } from '@app/config';
import {
  MAX_SALES_PDF_BYTES,
  type SalesDocumentStorage,
} from '../application/sales-documents.repository';

export const SALES_STORAGE_CONFIG = 'commerce.salesStorage';
const DOWNLOAD_TIMEOUT_MS = 3_500;

type SalesStorageConfig = NonNullable<
  ReturnType<typeof commerceConfig>['salesStorage']
>;

@Injectable()
export class SalesDocumentStorageAdapter
  implements SalesDocumentStorage, OnModuleDestroy
{
  private readonly bucket?: string;
  private readonly client?: S3Client;

  constructor(config: ConfigService) {
    const storage = config.get<SalesStorageConfig>(SALES_STORAGE_CONFIG);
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

  async put(assetKey: string, pdf: Buffer): Promise<void> {
    await this.requireClient().send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: assetKey,
        Body: pdf,
        ContentType: 'application/pdf',
      }),
      { abortSignal: AbortSignal.timeout(15_000) },
    );
  }

  async get(assetKey: string): Promise<Buffer> {
    const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
    const { Body, ContentLength } = await this.requireClient().send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: assetKey,
      }),
      { abortSignal: signal },
    );
    if (!(Body instanceof Readable)) throw new Error('Missing sales PDF body');
    const chunks: Buffer[] = [];
    let length = 0;
    const abort = () => Body.destroy(new Error('Sales PDF download timed out'));
    signal.addEventListener('abort', abort, { once: true });
    try {
      signal.throwIfAborted();
      if (ContentLength !== undefined && ContentLength > MAX_SALES_PDF_BYTES) {
        throw new Error('Sales PDF exceeds the download limit');
      }
      for await (const chunk of Body as AsyncIterable<unknown>) {
        if (!Buffer.isBuffer(chunk))
          throw new Error('Invalid sales PDF content');
        length += chunk.length;
        if (length > MAX_SALES_PDF_BYTES)
          throw new Error('Sales PDF exceeds the download limit');
        chunks.push(chunk);
      }
    } finally {
      signal.removeEventListener('abort', abort);
      Body.destroy();
    }
    const pdf = Buffer.concat(chunks, length);
    if (pdf.toString('ascii', 0, 5) !== '%PDF-')
      throw new Error('Invalid sales PDF format');
    return pdf;
  }

  async remove(assetKey: string): Promise<void> {
    await this.requireClient().send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: assetKey }),
      {
        abortSignal: AbortSignal.timeout(15_000),
      },
    );
  }

  onModuleDestroy(): void {
    this.client?.destroy();
  }

  private requireClient(): S3Client {
    if (!this.client)
      throw new Error('Commerce sales document storage is not configured');
    return this.client;
  }
}
