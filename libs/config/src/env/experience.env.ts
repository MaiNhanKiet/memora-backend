import { Expose, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  Validate,
  ValidateIf,
} from 'class-validator';
import { registerAs } from '@nestjs/config';
import {
  EnvHostname,
  EnvPort,
  EnvPostgresUrl,
  EnvSecret,
  GrpcUrlConstraint,
  parseEnvBoolean,
} from '../validation/env-constraints';
import { validateEnv } from '../validation/validate-env';
import { loadEnvFile } from './load-env-file';
import { NodeEnvironment, type NodeEnvName } from './node-environment';
import { validateQueueRedisEnv, type QueueRedisEnv } from './queue-redis.env';

const HTTP_URL_PATTERN = /^https?:\/\/[^\s]+$/i;

/** Optional text: undefined or blank becomes undefined, otherwise trimmed. */
function optionalText(value: unknown): unknown {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  return value;
}

function optionalInt(value: unknown): unknown {
  const text = optionalText(value);
  if (typeof text === 'string' && /^\d+$/.test(text)) {
    return Number(text);
  }
  return text;
}

const isPresent = (_: unknown, value: unknown): boolean => value !== undefined;

export const EXPERIENCE_DATABASE_NAME = 'memora';

export const EXPERIENCE_OWNED_SCHEMAS = ['memory', 'platform'] as const;

export type ExperienceOwnedSchema = (typeof EXPERIENCE_OWNED_SCHEMAS)[number];

export const EXPERIENCE_FORBIDDEN_SCHEMAS = [
  'iam',
  'catalog',
  'pricing',
  'inventory',
  'design',
  'ordering',
  'personalization',
  'production',
  'fulfillment',
  'after_sales',
] as const;

const POSTGRES_SUPERUSER_ROLES = new Set(['postgres']);

const requiredOutsideDevelopment = (env: { NODE_ENV?: unknown }): boolean =>
  env.NODE_ENV !== 'development';

const presentOrRequired =
  (key: string) =>
  (env: Record<string, unknown>): boolean =>
    requiredOutsideDevelopment(env) || env[key] !== undefined;

export class ExperienceEnvironment extends NodeEnvironment {
  @Expose()
  @EnvHostname()
  EXPERIENCE_GRPC_HOST!: string;

  @Expose()
  @EnvPort()
  EXPERIENCE_GRPC_PORT!: number;

  @Expose()
  @EnvHostname()
  EXPERIENCE_HEALTH_HOST!: string;

  @Expose()
  @EnvPort()
  EXPERIENCE_HEALTH_PORT!: number;

  @Expose()
  @EnvPostgresUrl()
  EXPERIENCE_DATABASE_URL!: string;

  @Expose()
  @EnvSecret(32)
  EXPERIENCE_INTERNAL_GRPC_SECRET!: string;

  // Knowledge documents (F-11, KNOW-001..007). Everything below is optional so the other
  // Experience features keep booting without it. Unset knowledge settings answer 503 on use.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  EXPERIENCE_KNOWLEDGE_S3_ENDPOINT?: string;

  // Optional host used only to sign browser-reachable presigned URLs.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  EXPERIENCE_KNOWLEDGE_S3_PUBLIC_ENDPOINT?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(1)
  EXPERIENCE_KNOWLEDGE_S3_REGION?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, {
    message: 'must be a valid bucket name',
  })
  EXPERIENCE_KNOWLEDGE_S3_BUCKET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(1)
  EXPERIENCE_KNOWLEDGE_S3_ACCESS_KEY_ID?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(1)
  EXPERIENCE_KNOWLEDGE_S3_SECRET_ACCESS_KEY?: string;

  // Python memora-lightrag service (documents index/remove).
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  EXPERIENCE_LIGHTRAG_URL?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(16)
  EXPERIENCE_LIGHTRAG_SECRET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalInt(value))
  @IsInt()
  @Min(1000)
  @Max(3_600_000)
  EXPERIENCE_LIGHTRAG_INDEX_TIMEOUT_MS!: number;

  // Client timeout of POST /v1/analyze (consultation chat, D-AI-09). The Python service cuts at 5 s.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalInt(value))
  @IsInt()
  @Min(500)
  @Max(15_000)
  EXPERIENCE_LIGHTRAG_ANALYZE_TIMEOUT_MS!: number;

  // Whole consultation turn budget (NFR-P-01: 20 s). Raise only for local tests with a slow
  // embedding provider; the Gateway waits at most 95 s.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalInt(value))
  @IsInt()
  @Min(10_000)
  @Max(90_000)
  EXPERIENCE_CONSULTATION_TURN_BUDGET_MS!: number;

  // Commerce catalog for the consultation chat (catalog options and product candidates,
  // D-AI-02 phase 2). Optional: without both, the chat answers without product data.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @IsOptional()
  @Validate(GrpcUrlConstraint)
  OPERATIONS_GRPC_URL?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @IsOptional()
  @EnvSecret(32)
  OPERATIONS_INTERNAL_GRPC_SECRET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @Validate(GrpcUrlConstraint)
  COMMERCE_GRPC_URL?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(32)
  COMMERCE_INTERNAL_GRPC_SECRET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @IsOptional()
  @Validate(GrpcUrlConstraint)
  IAM_GRPC_URL?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @IsOptional()
  @EnvSecret(32)
  IAM_INTERNAL_GRPC_SECRET?: string;

  // HMAC key of the signed upload token (D-AI-06). Never reuse another secret.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(32)
  EXPERIENCE_KNOWLEDGE_UPLOAD_TOKEN_SECRET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('EXPERIENCE_OBJECT_STORAGE_ENDPOINT'))
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  EXPERIENCE_OBJECT_STORAGE_ENDPOINT?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  EXPERIENCE_OBJECT_STORAGE_PUBLIC_ENDPOINT?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('EXPERIENCE_OBJECT_STORAGE_REGION'))
  @IsString()
  @MinLength(1)
  EXPERIENCE_OBJECT_STORAGE_REGION?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('EXPERIENCE_OBJECT_STORAGE_BUCKET'))
  @IsString()
  @MinLength(1)
  EXPERIENCE_OBJECT_STORAGE_BUCKET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('EXPERIENCE_OBJECT_STORAGE_ACCESS_KEY_ID'))
  @IsString()
  @MinLength(1)
  EXPERIENCE_OBJECT_STORAGE_ACCESS_KEY_ID?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('EXPERIENCE_OBJECT_STORAGE_SECRET_ACCESS_KEY'))
  @IsString()
  @MinLength(1)
  EXPERIENCE_OBJECT_STORAGE_SECRET_ACCESS_KEY?: string;

  // Email notifications (backlog 3.11). All optional: without the Resend key or sender the
  // notification rows are marked FAILED (EMAIL_NOT_CONFIGURED) instead of being sent.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(8)
  EXPERIENCE_RESEND_API_KEY?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(3)
  EXPERIENCE_EMAIL_FROM?: string;

  // Absolute web origin used to build links in emails (a relative actionPath is appended).
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  EXPERIENCE_NOTIFICATION_WEB_BASE_URL?: string;

  // Mobile push through FCM (plan notification-realtime-push, decision N5). Off by default; with
  // the flag off, or without a readable service account file, no PUSH delivery is created and
  // Firebase is never initialised.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvBoolean(value))
  @IsBoolean()
  PUSH_ENABLED!: boolean;

  // Path of the Firebase service account JSON (a mounted secret file, never baked into the image).
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(isPresent)
  @IsString()
  @MinLength(1)
  FIREBASE_SERVICE_ACCOUNT_FILE?: string;
}

export const DEFAULT_LIGHTRAG_ANALYZE_TIMEOUT_MS = 5500;
export const DEFAULT_CONSULTATION_TURN_BUDGET_MS = 20_000;

export interface ExperienceEnv {
  NODE_ENV: NodeEnvName;
  EXPERIENCE_GRPC_HOST: string;
  EXPERIENCE_GRPC_PORT: number;
  EXPERIENCE_HEALTH_HOST: string;
  EXPERIENCE_HEALTH_PORT: number;
  EXPERIENCE_DATABASE_URL: string;
  EXPERIENCE_INTERNAL_GRPC_SECRET: string;
  EXPERIENCE_KNOWLEDGE_S3_ENDPOINT: string | undefined;
  EXPERIENCE_KNOWLEDGE_S3_PUBLIC_ENDPOINT: string | undefined;
  EXPERIENCE_KNOWLEDGE_S3_REGION: string;
  EXPERIENCE_KNOWLEDGE_S3_BUCKET: string;
  EXPERIENCE_KNOWLEDGE_S3_ACCESS_KEY_ID: string | undefined;
  EXPERIENCE_KNOWLEDGE_S3_SECRET_ACCESS_KEY: string | undefined;
  EXPERIENCE_LIGHTRAG_URL: string | undefined;
  EXPERIENCE_LIGHTRAG_SECRET: string | undefined;
  EXPERIENCE_LIGHTRAG_INDEX_TIMEOUT_MS: number;
  EXPERIENCE_LIGHTRAG_ANALYZE_TIMEOUT_MS: number;
  EXPERIENCE_CONSULTATION_TURN_BUDGET_MS: number;
  COMMERCE_GRPC_URL: string | undefined;
  COMMERCE_INTERNAL_GRPC_SECRET: string | undefined;
  IAM_GRPC_URL?: string;
  IAM_INTERNAL_GRPC_SECRET?: string;
  EXPERIENCE_KNOWLEDGE_UPLOAD_TOKEN_SECRET: string | undefined;
  /** Shared BullMQ Redis (QUEUE_REDIS_*). Undefined when QUEUE_REDIS_HOST is not set. */
  knowledgeQueue: QueueRedisEnv | undefined;
  OPERATIONS_GRPC_URL?: string;
  OPERATIONS_INTERNAL_GRPC_SECRET?: string;
  EXPERIENCE_OBJECT_STORAGE_ENDPOINT?: string;
  EXPERIENCE_OBJECT_STORAGE_PUBLIC_ENDPOINT?: string;
  EXPERIENCE_OBJECT_STORAGE_REGION?: string;
  EXPERIENCE_OBJECT_STORAGE_BUCKET?: string;
  EXPERIENCE_OBJECT_STORAGE_ACCESS_KEY_ID?: string;
  EXPERIENCE_OBJECT_STORAGE_SECRET_ACCESS_KEY?: string;
  EXPERIENCE_RESEND_API_KEY?: string;
  EXPERIENCE_EMAIL_FROM?: string;
  EXPERIENCE_NOTIFICATION_WEB_BASE_URL?: string;
  PUSH_ENABLED: boolean;
  FIREBASE_SERVICE_ACCOUNT_FILE?: string;
}

export function validateExperienceEnv(
  source: NodeJS.ProcessEnv | Record<string, unknown>,
): ExperienceEnv {
  const validated = validateEnv(ExperienceEnvironment, {
    ...source,
    EXPERIENCE_GRPC_HOST: defaultText(source.EXPERIENCE_GRPC_HOST, '0.0.0.0'),
    EXPERIENCE_GRPC_PORT: defaultText(source.EXPERIENCE_GRPC_PORT, '50054'),
    EXPERIENCE_HEALTH_HOST: defaultText(
      source.EXPERIENCE_HEALTH_HOST,
      '127.0.0.1',
    ),
    EXPERIENCE_HEALTH_PORT: defaultText(source.EXPERIENCE_HEALTH_PORT, '5054'),
    EXPERIENCE_LIGHTRAG_INDEX_TIMEOUT_MS: defaultText(
      source.EXPERIENCE_LIGHTRAG_INDEX_TIMEOUT_MS,
      '600000',
    ),
    EXPERIENCE_LIGHTRAG_ANALYZE_TIMEOUT_MS: defaultText(
      source.EXPERIENCE_LIGHTRAG_ANALYZE_TIMEOUT_MS,
      String(DEFAULT_LIGHTRAG_ANALYZE_TIMEOUT_MS),
    ),
    EXPERIENCE_CONSULTATION_TURN_BUDGET_MS: defaultText(
      source.EXPERIENCE_CONSULTATION_TURN_BUDGET_MS,
      String(DEFAULT_CONSULTATION_TURN_BUDGET_MS),
    ),
    EXPERIENCE_OBJECT_STORAGE_REGION: defaultText(
      source.EXPERIENCE_OBJECT_STORAGE_REGION,
      'garage',
    ),
    EXPERIENCE_OBJECT_STORAGE_BUCKET: defaultText(
      source.EXPERIENCE_OBJECT_STORAGE_BUCKET,
      'memora-memory',
    ),
    PUSH_ENABLED: defaultText(source.PUSH_ENABLED, 'false'),
  });
  assertKnowledgeGroupsTogether(validated);
  if (
    Boolean(validated.IAM_GRPC_URL) !==
    Boolean(validated.IAM_INTERNAL_GRPC_SECRET)
  ) {
    throw new Error(
      'Experience Memory OTP requires IAM_GRPC_URL and IAM_INTERNAL_GRPC_SECRET together',
    );
  }
  if (
    (validated.OPERATIONS_GRPC_URL &&
      !validated.OPERATIONS_INTERNAL_GRPC_SECRET) ||
    (validated.COMMERCE_GRPC_URL && !validated.COMMERCE_INTERNAL_GRPC_SECRET)
  ) {
    throw new Error(
      'Configured Memory activation gRPC targets require their internal secrets',
    );
  }
  assertExperienceDatabaseUrl(
    validated.EXPERIENCE_DATABASE_URL,
    validated.NODE_ENV,
  );
  return {
    NODE_ENV: validated.NODE_ENV,
    EXPERIENCE_GRPC_HOST: validated.EXPERIENCE_GRPC_HOST,
    EXPERIENCE_GRPC_PORT: validated.EXPERIENCE_GRPC_PORT,
    EXPERIENCE_HEALTH_HOST: validated.EXPERIENCE_HEALTH_HOST,
    EXPERIENCE_HEALTH_PORT: validated.EXPERIENCE_HEALTH_PORT,
    EXPERIENCE_DATABASE_URL: validated.EXPERIENCE_DATABASE_URL,
    EXPERIENCE_INTERNAL_GRPC_SECRET: validated.EXPERIENCE_INTERNAL_GRPC_SECRET,
    EXPERIENCE_KNOWLEDGE_S3_ENDPOINT:
      validated.EXPERIENCE_KNOWLEDGE_S3_ENDPOINT,
    EXPERIENCE_KNOWLEDGE_S3_PUBLIC_ENDPOINT:
      validated.EXPERIENCE_KNOWLEDGE_S3_PUBLIC_ENDPOINT,
    EXPERIENCE_KNOWLEDGE_S3_REGION:
      validated.EXPERIENCE_KNOWLEDGE_S3_REGION ?? 'garage',
    EXPERIENCE_KNOWLEDGE_S3_BUCKET:
      validated.EXPERIENCE_KNOWLEDGE_S3_BUCKET ?? 'memora-knowledge',
    EXPERIENCE_KNOWLEDGE_S3_ACCESS_KEY_ID:
      validated.EXPERIENCE_KNOWLEDGE_S3_ACCESS_KEY_ID,
    EXPERIENCE_KNOWLEDGE_S3_SECRET_ACCESS_KEY:
      validated.EXPERIENCE_KNOWLEDGE_S3_SECRET_ACCESS_KEY,
    EXPERIENCE_LIGHTRAG_URL: validated.EXPERIENCE_LIGHTRAG_URL,
    EXPERIENCE_LIGHTRAG_SECRET: validated.EXPERIENCE_LIGHTRAG_SECRET,
    EXPERIENCE_LIGHTRAG_INDEX_TIMEOUT_MS:
      validated.EXPERIENCE_LIGHTRAG_INDEX_TIMEOUT_MS,
    EXPERIENCE_LIGHTRAG_ANALYZE_TIMEOUT_MS:
      validated.EXPERIENCE_LIGHTRAG_ANALYZE_TIMEOUT_MS,
    EXPERIENCE_CONSULTATION_TURN_BUDGET_MS:
      validated.EXPERIENCE_CONSULTATION_TURN_BUDGET_MS,
    COMMERCE_GRPC_URL: validated.COMMERCE_GRPC_URL,
    COMMERCE_INTERNAL_GRPC_SECRET: validated.COMMERCE_INTERNAL_GRPC_SECRET,
    IAM_GRPC_URL: validated.IAM_GRPC_URL,
    IAM_INTERNAL_GRPC_SECRET: validated.IAM_INTERNAL_GRPC_SECRET,
    EXPERIENCE_KNOWLEDGE_UPLOAD_TOKEN_SECRET:
      validated.EXPERIENCE_KNOWLEDGE_UPLOAD_TOKEN_SECRET,
    knowledgeQueue: readKnowledgeQueue(source),
    OPERATIONS_GRPC_URL: validated.OPERATIONS_GRPC_URL,
    OPERATIONS_INTERNAL_GRPC_SECRET: validated.OPERATIONS_INTERNAL_GRPC_SECRET,
    EXPERIENCE_OBJECT_STORAGE_ENDPOINT:
      validated.EXPERIENCE_OBJECT_STORAGE_ENDPOINT,
    EXPERIENCE_OBJECT_STORAGE_PUBLIC_ENDPOINT:
      validated.EXPERIENCE_OBJECT_STORAGE_PUBLIC_ENDPOINT,
    EXPERIENCE_OBJECT_STORAGE_REGION:
      validated.EXPERIENCE_OBJECT_STORAGE_REGION,
    EXPERIENCE_OBJECT_STORAGE_BUCKET:
      validated.EXPERIENCE_OBJECT_STORAGE_BUCKET,
    EXPERIENCE_OBJECT_STORAGE_ACCESS_KEY_ID:
      validated.EXPERIENCE_OBJECT_STORAGE_ACCESS_KEY_ID,
    EXPERIENCE_OBJECT_STORAGE_SECRET_ACCESS_KEY:
      validated.EXPERIENCE_OBJECT_STORAGE_SECRET_ACCESS_KEY,
    EXPERIENCE_RESEND_API_KEY: validated.EXPERIENCE_RESEND_API_KEY,
    EXPERIENCE_EMAIL_FROM: validated.EXPERIENCE_EMAIL_FROM,
    EXPERIENCE_NOTIFICATION_WEB_BASE_URL:
      validated.EXPERIENCE_NOTIFICATION_WEB_BASE_URL?.replace(/\/+$/, ''),
    PUSH_ENABLED: validated.PUSH_ENABLED,
    FIREBASE_SERVICE_ACCOUNT_FILE: validated.FIREBASE_SERVICE_ACCOUNT_FILE,
  };
}

/**
 * The knowledge queue is optional: QUEUE_REDIS_HOST unset leaves Experience bootable and
 * knowledge activation answers 503. Once the host is set, the whole QUEUE_REDIS_* group is
 * validated (same names and defaults as Operations), so a half-set group fails at boot.
 */
function readKnowledgeQueue(
  source: NodeJS.ProcessEnv | Record<string, unknown>,
): QueueRedisEnv | undefined {
  const host = source.QUEUE_REDIS_HOST;
  if (host === undefined || host === null || host === '') {
    return undefined;
  }
  return validateQueueRedisEnv(source);
}

/** S3 and LightRAG settings only make sense as a group; a half-set group is a mistake. */
function assertKnowledgeGroupsTogether(env: ExperienceEnvironment): void {
  const s3 = [
    env.EXPERIENCE_KNOWLEDGE_S3_ENDPOINT,
    env.EXPERIENCE_KNOWLEDGE_S3_ACCESS_KEY_ID,
    env.EXPERIENCE_KNOWLEDGE_S3_SECRET_ACCESS_KEY,
  ];
  if (
    s3.some((value) => value !== undefined) &&
    s3.some((value) => value === undefined)
  ) {
    throw new Error(
      'Environment validation failed: EXPERIENCE_KNOWLEDGE_S3_ENDPOINT, EXPERIENCE_KNOWLEDGE_S3_ACCESS_KEY_ID and EXPERIENCE_KNOWLEDGE_S3_SECRET_ACCESS_KEY must be set together',
    );
  }
  if (
    (env.COMMERCE_GRPC_URL === undefined) !==
    (env.COMMERCE_INTERNAL_GRPC_SECRET === undefined)
  ) {
    throw new Error(
      'Environment validation failed: COMMERCE_GRPC_URL and COMMERCE_INTERNAL_GRPC_SECRET must be set together',
    );
  }
  if (
    (env.EXPERIENCE_LIGHTRAG_URL === undefined) !==
    (env.EXPERIENCE_LIGHTRAG_SECRET === undefined)
  ) {
    throw new Error(
      'Environment validation failed: EXPERIENCE_LIGHTRAG_URL and EXPERIENCE_LIGHTRAG_SECRET must be set together',
    );
  }
}

export function loadExperienceRuntimeConfig(): ExperienceEnv {
  loadEnvFile();
  return validateExperienceEnv(process.env);
}

export const experienceConfig = registerAs('experience', () => {
  const env = validateExperienceEnv(process.env);
  return {
    nodeEnv: env.NODE_ENV,
    grpcHost: env.EXPERIENCE_GRPC_HOST,
    grpcPort: env.EXPERIENCE_GRPC_PORT,
    healthHost: env.EXPERIENCE_HEALTH_HOST,
    healthPort: env.EXPERIENCE_HEALTH_PORT,
    databaseUrl: env.EXPERIENCE_DATABASE_URL,
    internalGrpcSecret: env.EXPERIENCE_INTERNAL_GRPC_SECRET,
    knowledgeS3Endpoint: env.EXPERIENCE_KNOWLEDGE_S3_ENDPOINT,
    knowledgeS3PublicEndpoint: env.EXPERIENCE_KNOWLEDGE_S3_PUBLIC_ENDPOINT,
    knowledgeS3Region: env.EXPERIENCE_KNOWLEDGE_S3_REGION,
    knowledgeS3Bucket: env.EXPERIENCE_KNOWLEDGE_S3_BUCKET,
    knowledgeS3AccessKeyId: env.EXPERIENCE_KNOWLEDGE_S3_ACCESS_KEY_ID,
    knowledgeS3SecretAccessKey: env.EXPERIENCE_KNOWLEDGE_S3_SECRET_ACCESS_KEY,
    lightragUrl: env.EXPERIENCE_LIGHTRAG_URL,
    lightragSecret: env.EXPERIENCE_LIGHTRAG_SECRET,
    lightragIndexTimeoutMs: env.EXPERIENCE_LIGHTRAG_INDEX_TIMEOUT_MS,
    lightragAnalyzeTimeoutMs: env.EXPERIENCE_LIGHTRAG_ANALYZE_TIMEOUT_MS,
    consultationTurnBudgetMs: env.EXPERIENCE_CONSULTATION_TURN_BUDGET_MS,
    commerceGrpcUrl: env.COMMERCE_GRPC_URL,
    commerceInternalGrpcSecret: env.COMMERCE_INTERNAL_GRPC_SECRET,
    iamGrpcUrl: env.IAM_GRPC_URL,
    iamInternalGrpcSecret: env.IAM_INTERNAL_GRPC_SECRET,
    knowledgeUploadTokenSecret: env.EXPERIENCE_KNOWLEDGE_UPLOAD_TOKEN_SECRET,
    knowledgeQueue: env.knowledgeQueue,
    memoryActivation: {
      fulfillment:
        env.OPERATIONS_GRPC_URL && env.OPERATIONS_INTERNAL_GRPC_SECRET
          ? {
              url: env.OPERATIONS_GRPC_URL,
              secret: env.OPERATIONS_INTERNAL_GRPC_SECRET,
            }
          : undefined,
      ordering:
        env.COMMERCE_GRPC_URL && env.COMMERCE_INTERNAL_GRPC_SECRET
          ? {
              url: env.COMMERCE_GRPC_URL,
              secret: env.COMMERCE_INTERNAL_GRPC_SECRET,
            }
          : undefined,
    },
    storage: {
      endpoint: env.EXPERIENCE_OBJECT_STORAGE_ENDPOINT,
      publicEndpoint: env.EXPERIENCE_OBJECT_STORAGE_PUBLIC_ENDPOINT,
      region: env.EXPERIENCE_OBJECT_STORAGE_REGION ?? 'garage',
      bucket: env.EXPERIENCE_OBJECT_STORAGE_BUCKET ?? 'memora-memory',
      accessKeyId: env.EXPERIENCE_OBJECT_STORAGE_ACCESS_KEY_ID,
      secretAccessKey: env.EXPERIENCE_OBJECT_STORAGE_SECRET_ACCESS_KEY,
    },
    resendApiKey: env.EXPERIENCE_RESEND_API_KEY,
    emailFrom: env.EXPERIENCE_EMAIL_FROM,
    notificationWebBaseUrl: env.EXPERIENCE_NOTIFICATION_WEB_BASE_URL,
    pushEnabled: env.PUSH_ENABLED,
    firebaseServiceAccountFile: env.FIREBASE_SERVICE_ACCOUNT_FILE,
  };
});

export function toExperiencePoolConnectionString(url: string): string {
  const parsed = parseExperienceDatabaseUrl(url);
  parsed.searchParams.delete('schema');
  return parsed.toString();
}

export function assertExperienceDatabaseUrl(
  url: string,
  nodeEnv: NodeEnvName,
): void {
  const parsed = parseExperienceDatabaseUrl(url);
  const database = decodeURIComponent(
    parsed.pathname.replace(/^\/+|\/+$/g, ''),
  );
  if (database !== EXPERIENCE_DATABASE_NAME) {
    throw new Error(
      'Environment validation failed: EXPERIENCE_DATABASE_URL: must use database memora',
    );
  }

  const username = decodeURIComponent(parsed.username);
  if (username.trim() === '') {
    throw new Error(
      'Environment validation failed: EXPERIENCE_DATABASE_URL: must include a database user',
    );
  }
  if (
    nodeEnv === 'production' &&
    POSTGRES_SUPERUSER_ROLES.has(username.toLowerCase())
  ) {
    throw new Error(
      'Environment validation failed: EXPERIENCE_DATABASE_URL: production runtime must not use the PostgreSQL superuser',
    );
  }

  const schema = parsed.searchParams.get('schema');
  if (
    schema !== null &&
    !EXPERIENCE_OWNED_SCHEMAS.includes(schema as ExperienceOwnedSchema)
  ) {
    throw new Error(
      'Environment validation failed: EXPERIENCE_DATABASE_URL: schema must be an Experience schema',
    );
  }

  const optionTokens = (parsed.searchParams.get('options') ?? '')
    .split(/[^a-z0-9_]+/i)
    .filter((token) => token !== '');
  if (
    optionTokens.some((token) =>
      EXPERIENCE_FORBIDDEN_SCHEMAS.includes(
        token as (typeof EXPERIENCE_FORBIDDEN_SCHEMAS)[number],
      ),
    )
  ) {
    throw new Error(
      'Environment validation failed: EXPERIENCE_DATABASE_URL: must not set a non-Experience search_path',
    );
  }
}

function parseExperienceDatabaseUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      'Environment validation failed: EXPERIENCE_DATABASE_URL: must be a PostgreSQL connection URL',
    );
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(
      'Environment validation failed: EXPERIENCE_DATABASE_URL: must be a PostgreSQL connection URL',
    );
  }
  return parsed;
}

function defaultText(value: unknown, fallback: string): unknown {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return value;
}
