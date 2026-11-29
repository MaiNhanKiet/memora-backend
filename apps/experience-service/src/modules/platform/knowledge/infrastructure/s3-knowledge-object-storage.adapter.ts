import {
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  ObjectTooLargeError,
  type KnowledgeObjectStoragePort,
  type ObjectHead,
  type PresignedUrl,
  type PresignGetOptions,
  type PresignPutOptions,
} from '../application/knowledge-object-storage.port';

export interface S3KnowledgeStorageConfig {
  readonly endpoint: string;
  /** Browser-reachable host used only for presigning; defaults to `endpoint`. */
  readonly publicEndpoint?: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

/**
 * Garage-compatible adapter for the knowledge bucket. Path-style addressing is required by
 * Garage. SDK checksums are limited to "when required" because support for
 * `x-amz-checksum-*` differs between S3-compatible servers.
 */
export class S3KnowledgeObjectStorageAdapter implements KnowledgeObjectStoragePort {
  private readonly client: S3Client;
  private readonly signer: S3Client;

  constructor(private readonly config: S3KnowledgeStorageConfig) {
    this.client = this.createClient(config.endpoint);
    this.signer =
      config.publicEndpoint === undefined
        ? this.client
        : this.createClient(config.publicEndpoint);
  }

  private createClient(endpoint: string): S3Client {
    return new S3Client({
      endpoint,
      region: this.config.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  async presignPut(
    key: string,
    options: PresignPutOptions,
  ): Promise<PresignedUrl> {
    const expiresAt = new Date(Date.now() + options.expiresInSeconds * 1000);
    const url = await getSignedUrl(
      this.signer,
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        ContentType: options.contentType,
        ContentLength: options.contentLength,
      }),
      {
        expiresIn: options.expiresInSeconds,
        // The SDK presigner leaves Content-Type unsigned unless it is listed here.
        signableHeaders: new Set(['content-type', 'content-length']),
      },
    );
    return { url, expiresAt };
  }

  async presignGet(
    key: string,
    options: PresignGetOptions,
  ): Promise<PresignedUrl> {
    const expiresAt = new Date(Date.now() + options.expiresInSeconds * 1000);
    const url = await getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        ResponseContentType: options.contentType,
      }),
      { expiresIn: options.expiresInSeconds },
    );
    return { url, expiresAt };
  }

  async headObject(key: string): Promise<ObjectHead | undefined> {
    try {
      const output = await this.client.send(
        new HeadObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
      return {
        sizeBytes: output.ContentLength ?? 0,
        contentType: output.ContentType,
      };
    } catch (error: unknown) {
      if (isMissingObject(error)) {
        return undefined;
      }
      throw error;
    }
  }

  async getObject(
    key: string,
    maxBytes: number,
  ): Promise<Uint8Array | undefined> {
    let output: GetObjectCommandOutput;
    try {
      output = await this.client.send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
    } catch (error: unknown) {
      if (isMissingObject(error)) {
        return undefined;
      }
      throw error;
    }
    if (output.ContentLength !== undefined && output.ContentLength > maxBytes) {
      throw new ObjectTooLargeError(maxBytes);
    }
    if (output.Body === undefined) {
      return undefined;
    }
    const bytes = await output.Body.transformToByteArray();
    if (bytes.byteLength > maxBytes) {
      throw new ObjectTooLargeError(maxBytes);
    }
    return bytes;
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }),
    );
  }
}

function isMissingObject(error: unknown): boolean {
  return (
    error instanceof S3ServiceException &&
    (error.name === 'NoSuchKey' ||
      error.name === 'NotFound' ||
      error.$metadata.httpStatusCode === 404)
  );
}
