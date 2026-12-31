import { Expose, Transform } from 'class-transformer';
import { IsBoolean, IsOptional, Validate } from 'class-validator';
import { registerAs } from '@nestjs/config';
import {
  EnvHostname,
  EnvHttpUrl,
  EnvNonEmptyText,
  EnvPort,
  EnvPostgresUrl,
  EnvSecret,
  GrpcUrlConstraint,
  parseEnvBoolean,
  parseEnvText,
} from '../validation/env-constraints';
import { validateEnv } from '../validation/validate-env';
import { type CacheRedisEnv, validateCacheRedisEnv } from './cache-redis.env';
import { loadEnvFile } from './load-env-file';
import type { NodeEnvName } from './node-environment';
import {
  OperationsSettingsEnvironment,
  operationsSettingsDefaults,
  readOperationsSettings,
  toOperationsSettingsConfig,
  type OperationsSettings,
} from './operations-settings.env';

export const COMMERCE_OWNED_SCHEMAS = [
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

export type CommerceOwnedSchema = (typeof COMMERCE_OWNED_SCHEMAS)[number];

export const COMMERCE_FORBIDDEN_SCHEMAS = [
  'iam',
  'memory',
  'platform',
] as const;

const POSTGRES_SUPERUSER_ROLES = new Set(['postgres']);

export class CommerceEnvironment extends OperationsSettingsEnvironment {
  @Expose()
  @EnvHostname()
  COMMERCE_GRPC_HOST!: string;

  @Expose()
  @EnvPort()
  COMMERCE_GRPC_PORT!: number;

  @Expose()
  @EnvHostname()
  COMMERCE_HEALTH_HOST!: string;

  @Expose()
  @EnvPort()
  COMMERCE_HEALTH_PORT!: number;

  @Expose()
  @EnvPostgresUrl()
  COMMERCE_DATABASE_URL!: string;

  @Expose()
  @EnvSecret(32)
  COMMERCE_INTERNAL_GRPC_SECRET!: string;

  /**
   * This service's own gRPC address (host:port). The domains of the former operations-service and
   * the older Commerce domains still call each other over gRPC until each one is rewritten.
   */
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvText(value))
  @Validate(GrpcUrlConstraint)
  COMMERCE_GRPC_URL!: string;

  /** Optional: IAM profile checks and the pickup and delivery QR codes. */
  @Expose()
  @IsOptional()
  @Validate(GrpcUrlConstraint)
  IAM_GRPC_URL?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(32)
  IAM_INTERNAL_GRPC_SECRET?: string;

  /** Optional: Experience notifications (phase 5 inbox events). Unset = events are skipped. */
  @Expose()
  @IsOptional()
  @Validate(GrpcUrlConstraint)
  EXPERIENCE_GRPC_URL?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(32)
  EXPERIENCE_INTERNAL_GRPC_SECRET?: string;

  @Expose()
  @EnvHttpUrl()
  CATALOG_CDN_BASE_URL!: string;

  /** Optional: the web shop. A printed invoice shows a QR code to its order there. */
  @Expose()
  @IsOptional()
  @EnvHttpUrl()
  COMMERCE_WEB_BASE_URL?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  PAYOS_CLIENT_ID?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  PAYOS_API_KEY?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  PAYOS_CHECKSUM_KEY?: string;

  /** Only to talk to a stand-in of PayOS. Absent: the real one. */
  @Expose()
  @IsOptional()
  @EnvHttpUrl()
  PAYOS_BASE_URL?: string;

  // C3 (WP10): PayOS Payout ("chi ho") channel, separate from the collection keys above.
  @Expose()
  @IsOptional()
  @EnvSecret(1)
  PAYOS_PAYOUT_CLIENT_ID?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  PAYOS_PAYOUT_API_KEY?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  PAYOS_PAYOUT_CHECKSUM_KEY?: string;

  // Defaults to false: with the flag off only the manual refund path exists.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvBoolean(value))
  @IsBoolean()
  COMMERCE_PAYOS_PAYOUT_ENABLED!: boolean;

  // Optional account-name lookup before a payout: one pair only (Casso paykit or legacy VietQR).
  @Expose()
  @IsOptional()
  @EnvSecret(1)
  CASSO_APP_ID?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  CASSO_APP_SECRET?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  VIETQR_CLIENT_ID?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  VIETQR_API_KEY?: string;

  /** Only to talk to a stand-in of VietQR: the bank list, and the lookup of a name. */
  @Expose()
  @IsOptional()
  @EnvHttpUrl()
  VIETQR_BASE_URL?: string;

  @Expose()
  @IsOptional()
  @EnvHttpUrl()
  COMMERCE_SALES_STORAGE_ENDPOINT?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  COMMERCE_SALES_STORAGE_BUCKET?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  COMMERCE_SALES_STORAGE_ACCESS_KEY_ID?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY?: string;

  @Expose()
  @IsOptional()
  @EnvHttpUrl()
  COMMERCE_CATALOG_STORAGE_ENDPOINT?: string;

  /** Origin the browser uploads to (signed URLs). Defaults to COMMERCE_CATALOG_STORAGE_ENDPOINT. */
  @Expose()
  @IsOptional()
  @EnvHttpUrl()
  COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  COMMERCE_CATALOG_STORAGE_BUCKET?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(1)
  COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY?: string;

  // Optional: blanks made by AI. The key, the address of LightRAG and its secret go together.
  @Expose()
  @IsOptional()
  @EnvSecret(1)
  COMMERCE_MESHY_API_KEY?: string;

  @Expose()
  @EnvHttpUrl()
  COMMERCE_MESHY_BASE_URL!: string;

  @Expose()
  @EnvNonEmptyText()
  COMMERCE_MESHY_IMAGE_MODEL!: string;

  @Expose()
  @EnvNonEmptyText()
  COMMERCE_MESHY_3D_MODEL!: string;

  @Expose()
  @IsOptional()
  @EnvHttpUrl()
  COMMERCE_LIGHTRAG_URL?: string;

  @Expose()
  @IsOptional()
  @EnvSecret(16)
  COMMERCE_LIGHTRAG_SECRET?: string;
}

/** Meshy makes the model of a blank, LightRAG turns the talk with the customer into its prompt. */
export interface AiBlanksConfig {
  readonly meshyApiKey: string;
  readonly meshyBaseUrl: string;
  readonly imageModel: string;
  readonly model3d: string;
  readonly lightragUrl: string;
  readonly lightragSecret: string;
}

export interface CommerceEnv extends OperationsSettings {
  NODE_ENV: NodeEnvName;
  COMMERCE_GRPC_HOST: string;
  COMMERCE_GRPC_PORT: number;
  COMMERCE_HEALTH_HOST: string;
  COMMERCE_HEALTH_PORT: number;
  COMMERCE_DATABASE_URL: string;
  COMMERCE_INTERNAL_GRPC_SECRET: string;
  COMMERCE_GRPC_URL: string;
  IAM_GRPC_URL?: string;
  IAM_INTERNAL_GRPC_SECRET?: string;
  EXPERIENCE_GRPC_URL?: string;
  EXPERIENCE_INTERNAL_GRPC_SECRET?: string;
  CATALOG_CDN_BASE_URL: string;
  COMMERCE_WEB_BASE_URL?: string;
  PAYOS_CLIENT_ID?: string;
  PAYOS_API_KEY?: string;
  PAYOS_CHECKSUM_KEY?: string;
  PAYOS_BASE_URL?: string;
  PAYOS_PAYOUT_CLIENT_ID?: string;
  PAYOS_PAYOUT_API_KEY?: string;
  PAYOS_PAYOUT_CHECKSUM_KEY?: string;
  COMMERCE_PAYOS_PAYOUT_ENABLED: boolean;
  CASSO_APP_ID?: string;
  CASSO_APP_SECRET?: string;
  VIETQR_CLIENT_ID?: string;
  VIETQR_API_KEY?: string;
  VIETQR_BASE_URL?: string;
  COMMERCE_SALES_STORAGE_ENDPOINT?: string;
  COMMERCE_SALES_STORAGE_BUCKET?: string;
  COMMERCE_SALES_STORAGE_ACCESS_KEY_ID?: string;
  COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY?: string;
  COMMERCE_CATALOG_STORAGE_ENDPOINT?: string;
  COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT?: string;
  COMMERCE_CATALOG_STORAGE_BUCKET?: string;
  COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID?: string;
  COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY?: string;
  aiBlanks: AiBlanksConfig | undefined;
  /** Cache Redis for public catalog reads (`CACHE_REDIS_*`). Undefined when CACHE_REDIS_HOST is not set. */
  catalogCache: CacheRedisEnv | undefined;
}

export function validateCommerceEnv(
  source: NodeJS.ProcessEnv | Record<string, unknown>,
): CommerceEnv {
  const validated = validateEnv(CommerceEnvironment, {
    ...source,
    ...operationsSettingsDefaults(source),
    COMMERCE_GRPC_HOST: defaultText(source.COMMERCE_GRPC_HOST, '0.0.0.0'),
    COMMERCE_GRPC_PORT: defaultText(source.COMMERCE_GRPC_PORT, '50052'),
    COMMERCE_HEALTH_HOST: defaultText(source.COMMERCE_HEALTH_HOST, '127.0.0.1'),
    COMMERCE_HEALTH_PORT: defaultText(source.COMMERCE_HEALTH_PORT, '5052'),
    COMMERCE_WEB_BASE_URL: optionalText(source.COMMERCE_WEB_BASE_URL),
    CATALOG_CDN_BASE_URL: defaultText(
      source.CATALOG_CDN_BASE_URL,
      'https://cdn.memora.style',
    ),
    IAM_GRPC_URL: optionalText(source.IAM_GRPC_URL),
    IAM_INTERNAL_GRPC_SECRET: optionalText(source.IAM_INTERNAL_GRPC_SECRET),
    EXPERIENCE_GRPC_URL: optionalText(source.EXPERIENCE_GRPC_URL),
    EXPERIENCE_INTERNAL_GRPC_SECRET: optionalText(
      source.EXPERIENCE_INTERNAL_GRPC_SECRET,
    ),
    PAYOS_CLIENT_ID: optionalText(source.PAYOS_CLIENT_ID),
    PAYOS_API_KEY: optionalText(source.PAYOS_API_KEY),
    PAYOS_CHECKSUM_KEY: optionalText(source.PAYOS_CHECKSUM_KEY),
    PAYOS_BASE_URL: optionalText(source.PAYOS_BASE_URL),
    PAYOS_PAYOUT_CLIENT_ID: optionalText(source.PAYOS_PAYOUT_CLIENT_ID),
    PAYOS_PAYOUT_API_KEY: optionalText(source.PAYOS_PAYOUT_API_KEY),
    PAYOS_PAYOUT_CHECKSUM_KEY: optionalText(source.PAYOS_PAYOUT_CHECKSUM_KEY),
    COMMERCE_PAYOS_PAYOUT_ENABLED: defaultText(
      source.COMMERCE_PAYOS_PAYOUT_ENABLED,
      'false',
    ),
    CASSO_APP_ID: optionalText(source.CASSO_APP_ID),
    CASSO_APP_SECRET: optionalText(source.CASSO_APP_SECRET),
    VIETQR_CLIENT_ID: optionalText(source.VIETQR_CLIENT_ID),
    VIETQR_API_KEY: optionalText(source.VIETQR_API_KEY),
    VIETQR_BASE_URL: optionalText(source.VIETQR_BASE_URL),
    COMMERCE_SALES_STORAGE_ENDPOINT: optionalText(
      source.COMMERCE_SALES_STORAGE_ENDPOINT,
    ),
    COMMERCE_SALES_STORAGE_BUCKET: optionalText(
      source.COMMERCE_SALES_STORAGE_BUCKET,
    ),
    COMMERCE_SALES_STORAGE_ACCESS_KEY_ID: optionalText(
      source.COMMERCE_SALES_STORAGE_ACCESS_KEY_ID,
    ),
    COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY: optionalText(
      source.COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY,
    ),
    COMMERCE_CATALOG_STORAGE_ENDPOINT: optionalText(
      source.COMMERCE_CATALOG_STORAGE_ENDPOINT,
    ),
    COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT: optionalText(
      source.COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT,
    ),
    COMMERCE_CATALOG_STORAGE_BUCKET: optionalText(
      source.COMMERCE_CATALOG_STORAGE_BUCKET,
    ),
    COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID: optionalText(
      source.COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID,
    ),
    COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY: optionalText(
      source.COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY,
    ),
    COMMERCE_MESHY_API_KEY: optionalText(source.COMMERCE_MESHY_API_KEY),
    COMMERCE_MESHY_BASE_URL: defaultText(
      source.COMMERCE_MESHY_BASE_URL,
      'https://api.meshy.ai/openapi/v2',
    ),
    COMMERCE_MESHY_IMAGE_MODEL: defaultText(
      source.COMMERCE_MESHY_IMAGE_MODEL,
      'nano-banana-2-lite',
    ),
    COMMERCE_MESHY_3D_MODEL: defaultText(
      source.COMMERCE_MESHY_3D_MODEL,
      'meshy-7.5',
    ),
    COMMERCE_LIGHTRAG_URL: optionalText(source.COMMERCE_LIGHTRAG_URL),
    COMMERCE_LIGHTRAG_SECRET: optionalText(source.COMMERCE_LIGHTRAG_SECRET),
  });
  const storage = [
    validated.COMMERCE_SALES_STORAGE_ENDPOINT,
    validated.COMMERCE_SALES_STORAGE_BUCKET,
    validated.COMMERCE_SALES_STORAGE_ACCESS_KEY_ID,
    validated.COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY,
  ];
  if (storage.some(Boolean) && !storage.every(Boolean)) {
    throw new Error(
      'Commerce sales document storage requires all COMMERCE_SALES_STORAGE_* settings',
    );
  }
  const catalogStorage = [
    validated.COMMERCE_CATALOG_STORAGE_ENDPOINT,
    validated.COMMERCE_CATALOG_STORAGE_BUCKET,
    validated.COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID,
    validated.COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY,
  ];
  if (catalogStorage.some(Boolean) && !catalogStorage.every(Boolean)) {
    throw new Error(
      'Commerce catalog gallery storage requires all COMMERCE_CATALOG_STORAGE_* settings',
    );
  }
  if (validated.IAM_GRPC_URL && !validated.IAM_INTERNAL_GRPC_SECRET) {
    throw new Error(
      'IAM_GRPC_URL requires IAM_INTERNAL_GRPC_SECRET for Commerce',
    );
  }
  if (
    validated.EXPERIENCE_GRPC_URL &&
    !validated.EXPERIENCE_INTERNAL_GRPC_SECRET
  ) {
    throw new Error(
      'EXPERIENCE_GRPC_URL requires EXPERIENCE_INTERNAL_GRPC_SECRET for Commerce',
    );
  }
  assertCommerceDatabaseUrl(
    validated.COMMERCE_DATABASE_URL,
    validated.NODE_ENV,
  );
  return {
    ...readOperationsSettings(validated),
    NODE_ENV: validated.NODE_ENV,
    COMMERCE_GRPC_HOST: validated.COMMERCE_GRPC_HOST,
    COMMERCE_GRPC_PORT: validated.COMMERCE_GRPC_PORT,
    COMMERCE_HEALTH_HOST: validated.COMMERCE_HEALTH_HOST,
    COMMERCE_HEALTH_PORT: validated.COMMERCE_HEALTH_PORT,
    COMMERCE_DATABASE_URL: validated.COMMERCE_DATABASE_URL,
    COMMERCE_INTERNAL_GRPC_SECRET: validated.COMMERCE_INTERNAL_GRPC_SECRET,
    COMMERCE_GRPC_URL: validated.COMMERCE_GRPC_URL,
    IAM_GRPC_URL: validated.IAM_GRPC_URL,
    IAM_INTERNAL_GRPC_SECRET: validated.IAM_INTERNAL_GRPC_SECRET,
    EXPERIENCE_GRPC_URL: validated.EXPERIENCE_GRPC_URL,
    EXPERIENCE_INTERNAL_GRPC_SECRET: validated.EXPERIENCE_INTERNAL_GRPC_SECRET,
    CATALOG_CDN_BASE_URL: validated.CATALOG_CDN_BASE_URL,
    COMMERCE_WEB_BASE_URL: validated.COMMERCE_WEB_BASE_URL?.replace(/\/+$/, ''),
    PAYOS_CLIENT_ID: validated.PAYOS_CLIENT_ID,
    PAYOS_API_KEY: validated.PAYOS_API_KEY,
    PAYOS_CHECKSUM_KEY: validated.PAYOS_CHECKSUM_KEY,
    PAYOS_BASE_URL: validated.PAYOS_BASE_URL,
    PAYOS_PAYOUT_CLIENT_ID: validated.PAYOS_PAYOUT_CLIENT_ID,
    PAYOS_PAYOUT_API_KEY: validated.PAYOS_PAYOUT_API_KEY,
    PAYOS_PAYOUT_CHECKSUM_KEY: validated.PAYOS_PAYOUT_CHECKSUM_KEY,
    COMMERCE_PAYOS_PAYOUT_ENABLED: validated.COMMERCE_PAYOS_PAYOUT_ENABLED,
    CASSO_APP_ID: validated.CASSO_APP_ID,
    CASSO_APP_SECRET: validated.CASSO_APP_SECRET,
    VIETQR_CLIENT_ID: validated.VIETQR_CLIENT_ID,
    VIETQR_API_KEY: validated.VIETQR_API_KEY,
    VIETQR_BASE_URL: validated.VIETQR_BASE_URL,
    COMMERCE_SALES_STORAGE_ENDPOINT: validated.COMMERCE_SALES_STORAGE_ENDPOINT,
    COMMERCE_SALES_STORAGE_BUCKET: validated.COMMERCE_SALES_STORAGE_BUCKET,
    COMMERCE_SALES_STORAGE_ACCESS_KEY_ID:
      validated.COMMERCE_SALES_STORAGE_ACCESS_KEY_ID,
    COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY:
      validated.COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY,
    COMMERCE_CATALOG_STORAGE_ENDPOINT:
      validated.COMMERCE_CATALOG_STORAGE_ENDPOINT,
    COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT:
      validated.COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT,
    COMMERCE_CATALOG_STORAGE_BUCKET: validated.COMMERCE_CATALOG_STORAGE_BUCKET,
    COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID:
      validated.COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID,
    COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY:
      validated.COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY,
    aiBlanks: readAiBlanks(validated),
    catalogCache: readCatalogCache(source),
  };
}

function readAiBlanks(env: CommerceEnvironment): AiBlanksConfig | undefined {
  const {
    COMMERCE_MESHY_API_KEY: meshyApiKey,
    COMMERCE_LIGHTRAG_URL: lightragUrl,
    COMMERCE_LIGHTRAG_SECRET: lightragSecret,
  } = env;
  if (!meshyApiKey && !lightragUrl && !lightragSecret) return undefined;
  if (!meshyApiKey || !lightragUrl || !lightragSecret) {
    throw new Error(
      'AI blanks require COMMERCE_MESHY_API_KEY, COMMERCE_LIGHTRAG_URL and COMMERCE_LIGHTRAG_SECRET together',
    );
  }
  return {
    meshyApiKey,
    meshyBaseUrl: withoutEndSlash(env.COMMERCE_MESHY_BASE_URL),
    imageModel: env.COMMERCE_MESHY_IMAGE_MODEL,
    model3d: env.COMMERCE_MESHY_3D_MODEL,
    lightragUrl: withoutEndSlash(lightragUrl),
    lightragSecret,
  };
}

function withoutEndSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/** Optional; once CACHE_REDIS_HOST is set the whole group is validated, so a half-set group fails at boot. */
function readCatalogCache(
  source: NodeJS.ProcessEnv | Record<string, unknown>,
): CacheRedisEnv | undefined {
  const host = source.CACHE_REDIS_HOST;
  if (host === undefined || host === null || host === '') {
    return undefined;
  }
  return validateCacheRedisEnv(source);
}

export function loadCommerceRuntimeConfig(): CommerceEnv {
  loadEnvFile();
  return validateCommerceEnv(process.env);
}

const PAYOS_DEFAULT_BASE_URL = 'https://api-merchant.payos.vn';
const VIETQR_DEFAULT_BASE_URL = 'https://api.vietqr.io';

export const commerceConfig = registerAs('commerce', () => {
  const env = validateCommerceEnv(process.env);
  const { PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY } = env;
  const {
    COMMERCE_SALES_STORAGE_ENDPOINT: endpoint,
    COMMERCE_SALES_STORAGE_BUCKET: bucket,
    COMMERCE_SALES_STORAGE_ACCESS_KEY_ID: accessKeyId,
    COMMERCE_SALES_STORAGE_SECRET_ACCESS_KEY: secretAccessKey,
    COMMERCE_CATALOG_STORAGE_ENDPOINT: catalogEndpoint,
    COMMERCE_CATALOG_STORAGE_PUBLIC_ENDPOINT: catalogPublicEndpoint,
    COMMERCE_CATALOG_STORAGE_BUCKET: catalogBucket,
    COMMERCE_CATALOG_STORAGE_ACCESS_KEY_ID: catalogAccessKeyId,
    COMMERCE_CATALOG_STORAGE_SECRET_ACCESS_KEY: catalogSecretAccessKey,
  } = env;
  return {
    ...toOperationsSettingsConfig(env),
    nodeEnv: env.NODE_ENV,
    grpcHost: env.COMMERCE_GRPC_HOST,
    grpcPort: env.COMMERCE_GRPC_PORT,
    healthHost: env.COMMERCE_HEALTH_HOST,
    healthPort: env.COMMERCE_HEALTH_PORT,
    databaseUrl: env.COMMERCE_DATABASE_URL,
    internalGrpcSecret: env.COMMERCE_INTERNAL_GRPC_SECRET,
    selfGrpc: {
      url: env.COMMERCE_GRPC_URL,
      secret: env.COMMERCE_INTERNAL_GRPC_SECRET,
    },
    iamGrpcUrl: env.IAM_GRPC_URL,
    iamInternalGrpcSecret: env.IAM_INTERNAL_GRPC_SECRET,
    experienceNotifications:
      env.EXPERIENCE_GRPC_URL && env.EXPERIENCE_INTERNAL_GRPC_SECRET
        ? {
            url: env.EXPERIENCE_GRPC_URL,
            secret: env.EXPERIENCE_INTERNAL_GRPC_SECRET,
          }
        : undefined,
    catalogCdnBaseUrl: env.CATALOG_CDN_BASE_URL,
    webBaseUrl: env.COMMERCE_WEB_BASE_URL,
    catalogCache: env.catalogCache,
    aiBlanks: env.aiBlanks,
    salesStorage:
      endpoint && bucket && accessKeyId && secretAccessKey
        ? { endpoint, bucket, accessKeyId, secretAccessKey }
        : undefined,
    catalogStorage:
      catalogEndpoint &&
      catalogBucket &&
      catalogAccessKeyId &&
      catalogSecretAccessKey
        ? {
            endpoint: catalogEndpoint,
            publicEndpoint: catalogPublicEndpoint ?? catalogEndpoint,
            bucket: catalogBucket,
            accessKeyId: catalogAccessKeyId,
            secretAccessKey: catalogSecretAccessKey,
          }
        : undefined,
    payos:
      PAYOS_CLIENT_ID && PAYOS_API_KEY && PAYOS_CHECKSUM_KEY
        ? {
            clientId: PAYOS_CLIENT_ID,
            apiKey: PAYOS_API_KEY,
            checksumKey: PAYOS_CHECKSUM_KEY,
            baseUrl: env.PAYOS_BASE_URL ?? PAYOS_DEFAULT_BASE_URL,
          }
        : undefined,
    payosPayout: readPayosPayoutConfig(env),
  };
});

export type AccountLookupConfig =
  | { readonly state: 'NONE' }
  | { readonly state: 'MISCONFIGURED'; readonly reason: string }
  | {
      readonly state: 'READY';
      readonly provider: 'CASSO';
      readonly appId: string;
      readonly appSecret: string;
    }
  | {
      readonly state: 'READY';
      readonly provider: 'VIETQR_LEGACY';
      readonly clientId: string;
      readonly apiKey: string;
    };

export interface PayosPayoutConfig {
  /** COMMERCE_PAYOS_PAYOUT_ENABLED. New payouts need this and complete credentials. */
  readonly enabled: boolean;
  /** All three PAYOS_PAYOUT_* keys, or undefined when any is missing. */
  readonly credentials?: {
    readonly clientId: string;
    readonly apiKey: string;
    readonly checksumKey: string;
  };
  /** Half-configured or both lookup pairs set: payouts are blocked, the service still boots. */
  readonly lookup: AccountLookupConfig;
  readonly baseUrl: string;
  readonly vietqrBaseUrl: string;
}

/** C3 (WP10). Read once; a partial group does not stop the service, it blocks payouts. */
export function readPayosPayoutConfig(
  env: Pick<
    CommerceEnv,
    | 'PAYOS_PAYOUT_CLIENT_ID'
    | 'PAYOS_PAYOUT_API_KEY'
    | 'PAYOS_PAYOUT_CHECKSUM_KEY'
    | 'COMMERCE_PAYOS_PAYOUT_ENABLED'
    | 'CASSO_APP_ID'
    | 'CASSO_APP_SECRET'
    | 'VIETQR_CLIENT_ID'
    | 'VIETQR_API_KEY'
    | 'PAYOS_BASE_URL'
    | 'VIETQR_BASE_URL'
  >,
): PayosPayoutConfig {
  const {
    PAYOS_PAYOUT_CLIENT_ID: clientId,
    PAYOS_PAYOUT_API_KEY: apiKey,
    PAYOS_PAYOUT_CHECKSUM_KEY: checksumKey,
  } = env;
  return {
    enabled: env.COMMERCE_PAYOS_PAYOUT_ENABLED,
    credentials:
      clientId && apiKey && checksumKey
        ? { clientId, apiKey, checksumKey }
        : undefined,
    lookup: readAccountLookupConfig(env),
    baseUrl: env.PAYOS_BASE_URL ?? PAYOS_DEFAULT_BASE_URL,
    vietqrBaseUrl: env.VIETQR_BASE_URL ?? VIETQR_DEFAULT_BASE_URL,
  };
}

function readAccountLookupConfig(
  env: Pick<
    CommerceEnv,
    'CASSO_APP_ID' | 'CASSO_APP_SECRET' | 'VIETQR_CLIENT_ID' | 'VIETQR_API_KEY'
  >,
): AccountLookupConfig {
  const { CASSO_APP_ID: appId, CASSO_APP_SECRET: appSecret } = env;
  const { VIETQR_CLIENT_ID: clientId, VIETQR_API_KEY: apiKey } = env;
  const casso = Boolean(appId || appSecret);
  const vietqr = Boolean(clientId || apiKey);
  if (casso && vietqr)
    return {
      state: 'MISCONFIGURED',
      reason: 'Set only one account lookup pair (CASSO_* or VIETQR_*)',
    };
  if (casso)
    return appId && appSecret
      ? { state: 'READY', provider: 'CASSO', appId, appSecret }
      : {
          state: 'MISCONFIGURED',
          reason: 'CASSO_APP_ID and CASSO_APP_SECRET must be set together',
        };
  if (vietqr)
    return clientId && apiKey
      ? { state: 'READY', provider: 'VIETQR_LEGACY', clientId, apiKey }
      : {
          state: 'MISCONFIGURED',
          reason: 'VIETQR_CLIENT_ID and VIETQR_API_KEY must be set together',
        };
  return { state: 'NONE' };
}

export function toCommercePoolConnectionString(url: string): string {
  const parsed = parseCommerceDatabaseUrl(url);
  parsed.searchParams.delete('schema');
  return parsed.toString();
}

export function assertCommerceDatabaseUrl(
  url: string,
  nodeEnv: NodeEnvName,
): void {
  const parsed = parseCommerceDatabaseUrl(url);
  const database = decodeURIComponent(
    parsed.pathname.replace(/^\/+|\/+$/g, ''),
  );
  if (database === '') {
    throw new Error(
      'Environment validation failed: COMMERCE_DATABASE_URL: must name a database',
    );
  }

  const username = decodeURIComponent(parsed.username);
  if (username.trim() === '') {
    throw new Error(
      'Environment validation failed: COMMERCE_DATABASE_URL: must include a database user',
    );
  }
  if (
    nodeEnv === 'production' &&
    POSTGRES_SUPERUSER_ROLES.has(username.toLowerCase())
  ) {
    throw new Error(
      'Environment validation failed: COMMERCE_DATABASE_URL: production runtime must not use the PostgreSQL superuser',
    );
  }

  const schema = parsed.searchParams.get('schema');
  if (
    schema !== null &&
    !COMMERCE_OWNED_SCHEMAS.includes(schema as CommerceOwnedSchema)
  ) {
    throw new Error(
      'Environment validation failed: COMMERCE_DATABASE_URL: schema must be a Commerce schema',
    );
  }

  const optionTokens = (parsed.searchParams.get('options') ?? '')
    .split(/[^a-z0-9_]+/i)
    .filter((token) => token !== '');
  if (
    optionTokens.some((token) =>
      COMMERCE_FORBIDDEN_SCHEMAS.includes(
        token as (typeof COMMERCE_FORBIDDEN_SCHEMAS)[number],
      ),
    )
  ) {
    throw new Error(
      'Environment validation failed: COMMERCE_DATABASE_URL: must not set a non-Commerce search_path',
    );
  }
}

function parseCommerceDatabaseUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      'Environment validation failed: COMMERCE_DATABASE_URL: must be a PostgreSQL connection URL',
    );
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(
      'Environment validation failed: COMMERCE_DATABASE_URL: must be a PostgreSQL connection URL',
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

function optionalText(value: unknown): unknown {
  const normalized = parseEnvText(value);
  return normalized === '' ? undefined : normalized;
}
