import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ScanPictures } from '../application/scan-pictures.port';

const NOT_FOUND = 404;

/** The bucket of the worker, not the one of Experience. */
@Injectable()
export class S3ScanPictures implements ScanPictures {
  private readonly storage?: {
    readonly client: S3Client;
    readonly bucket: string;
  };

  constructor(config: ConfigService) {
    const read = (name: string) =>
      config.get<string>(`commerce.objectStorage${name}`);
    const [endpoint, region, bucket, accessKeyId, secretAccessKey] = [
      'Endpoint',
      'Region',
      'Bucket',
      'AccessKeyId',
      'SecretAccessKey',
    ].map(read);
    if (!endpoint || !region || !bucket) return;
    if (!accessKeyId || !secretAccessKey) return;
    this.storage = {
      bucket,
      client: new S3Client({
        endpoint,
        region,
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
        // Not every S3 server knows the newer checksums.
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
        maxAttempts: 2,
        requestHandler: { connectionTimeout: 1500, requestTimeout: 3000 },
      }),
    };
  }

  async has(key: string): Promise<boolean> {
    const { client, bucket } = this.require();
    try {
      await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return true;
    } catch (error: unknown) {
      const status =
        error instanceof S3ServiceException
          ? error.$metadata.httpStatusCode
          : undefined;
      if (status === NOT_FOUND) return false;
      throw error;
    }
  }

  async save(key: string, png: Buffer): Promise<void> {
    const { client, bucket } = this.require();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: png,
        ContentType: 'image/png',
      }),
    );
  }

  private require() {
    if (!this.storage) throw new Error('The storage is not configured');
    return this.storage;
  }
}
