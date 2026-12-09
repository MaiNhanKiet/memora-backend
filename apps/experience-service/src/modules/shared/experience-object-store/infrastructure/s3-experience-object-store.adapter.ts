import {
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  ObjectTooLargeError,
  type ExperienceObjectStorePort,
} from '../experience-object-store.port';

export interface ExperienceObjectStoreConfig {
  readonly endpoint: string;
  /** Browser-reachable host used only for presigning; defaults to `endpoint`. */
  readonly publicEndpoint?: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

/** Garage-compatible adapter (path-style, checksums only when required), like the memory adapter. */
export class S3ExperienceObjectStoreAdapter implements ExperienceObjectStorePort {
  readonly available = true;
  private readonly client: S3Client;
  private readonly signer: S3Client;

  constructor(private readonly config: ExperienceObjectStoreConfig) {
    this.client = this.createClient(config.endpoint);
    this.signer =
      config.publicEndpoint === undefined ||
      config.publicEndpoint === config.endpoint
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

  async putObject(
    key: string,
    bytes: Uint8Array,
    contentType: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: bytes,
        ContentType: contentType,
        ContentLength: bytes.byteLength,
      }),
    );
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
      if (isMissingObject(error)) return undefined;
      throw error;
    }
    if (output.ContentLength !== undefined && output.ContentLength > maxBytes)
      throw new ObjectTooLargeError(maxBytes);
    if (output.Body === undefined) return undefined;
    const bytes = await output.Body.transformToByteArray();
    if (bytes.byteLength > maxBytes) throw new ObjectTooLargeError(maxBytes);
    return bytes;
  }

  async listObjectKeys(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.config.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const item of page.Contents ?? [])
        if (item.Key !== undefined) keys.push(item.Key);
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token !== undefined);
    return keys;
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }),
    );
  }

  presignDownload(
    key: string,
    expiresInSeconds: number,
    fileName: string,
  ): Promise<string> {
    return getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename="${fileName.replace(/[^A-Za-z0-9._-]/g, '_')}"`,
      }),
      { expiresIn: expiresInSeconds },
    );
  }
}

/** Used when EXPERIENCE_OBJECT_STORAGE_* is not configured. */
export class UnconfiguredExperienceObjectStore implements ExperienceObjectStorePort {
  readonly available = false;

  private unavailable(): Promise<never> {
    return Promise.reject(
      new Error('Experience object storage is not configured'),
    );
  }

  putObject(): Promise<void> {
    return this.unavailable();
  }

  getObject(): Promise<Uint8Array | undefined> {
    return this.unavailable();
  }

  listObjectKeys(): Promise<string[]> {
    return this.unavailable();
  }

  deleteObject(): Promise<void> {
    return this.unavailable();
  }

  presignDownload(): Promise<string> {
    return this.unavailable();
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
