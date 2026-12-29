import { Expose, Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  EnvNonEmptyText,
  parseEnvBoolean,
} from '../validation/env-constraints';
import { NodeEnvironment } from './node-environment';

const DEVICE_CODE_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const MQTT_URL_PATTERN = /^mqtts?:\/\/[^\s/]+(:\d+)?\/?$/i;
const HTTP_URL_PATTERN = /^https?:\/\/[^\s]+$/i;

/** Capture, MQTT and object-storage settings are mandatory everywhere except development. */
const requiredOutsideDevelopment = (env: { NODE_ENV?: unknown }): boolean =>
  env.NODE_ENV !== 'development';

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

function parseEnvNumber(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() !== '') {
    return Number(value.trim());
  }
  return value;
}

function parseDeviceCodes(value: unknown): unknown {
  if (value === undefined || value === null) {
    return [];
  }
  if (typeof value !== 'string') {
    return value;
  }
  return value
    .split(',')
    .map((code) => code.trim())
    .filter((code) => code !== '');
}

/** Longest display name of a capture device. */
const DEVICE_LABEL_MAX_LENGTH = 60;

/**
 * `code=Label;code=Label`. Blank means no labels. Returns a string (the error) when the
 * value is malformed, so validation fails at startup instead of silently dropping a label.
 */
function parseDeviceLabels(value: unknown): unknown {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value !== 'string') {
    return value;
  }
  const labels = new Map<string, string>();
  for (const entry of value.split(';')) {
    if (entry.trim() === '') {
      continue;
    }
    const separator = entry.indexOf('=');
    const code = separator < 0 ? '' : entry.slice(0, separator).trim();
    const label = separator < 0 ? '' : entry.slice(separator + 1).trim();
    if (
      !DEVICE_CODE_PATTERN.test(code) ||
      label === '' ||
      label.length > DEVICE_LABEL_MAX_LENGTH ||
      labels.has(code)
    ) {
      return 'invalid';
    }
    labels.set(code, label);
  }
  return Object.fromEntries(labels);
}

/** Validate when set; when unset only outside development. */
const presentOrRequired =
  (key: string) =>
  (env: Record<string, unknown>): boolean =>
    requiredOutsideDevelopment(env) || env[key] !== undefined;

/**
 * The `OPERATIONS_*` settings of the domains that came from the former operations-service
 * (personalization, production, fulfillment, after-sales). They keep their names and rules;
 * CommerceEnvironment extends this class, so they are validated with the Commerce config.
 */
export class OperationsSettingsEnvironment extends NodeEnvironment {
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsString()
  @MinLength(32)
  OPERATIONS_PICKUP_QR_SECRET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvNumber(value))
  @IsInt()
  @Min(30)
  @Max(900)
  OPERATIONS_PICKUP_QR_TTL_SECONDS!: number;

  @Expose()
  @Matches(/^[0-6](,[0-6])*$/)
  OPERATIONS_PICKUP_STORE_DAYS!: string;

  @Expose()
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  OPERATIONS_PICKUP_STORE_CLOSE_TIME!: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @Matches(HTTP_URL_PATTERN)
  OPERATIONS_DELIVERY_OSRM_BASE_URL?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => {
    const input = optionalText(value);
    return typeof input === 'string' ? Number(input) : input;
  })
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsNumber()
  @Min(-90)
  @Max(90)
  OPERATIONS_DELIVERY_STORE_LATITUDE?: number;

  @Expose()
  @Transform(({ value }: { value: unknown }) => {
    const input = optionalText(value);
    return typeof input === 'string' ? Number(input) : input;
  })
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsNumber()
  @Min(-180)
  @Max(180)
  OPERATIONS_DELIVERY_STORE_LONGITUDE?: number;

  // SHIP-MAP: the Store shown to shippers (single Store). Name and address go together.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(120)
  OPERATIONS_DELIVERY_STORE_NAME?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(300)
  OPERATIONS_DELIVERY_STORE_ADDRESS?: string;

  // Vietnamese number: 0xxxxxxxxx or +84xxxxxxxxx (9-10 digits after the prefix).
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @Matches(/^(0|\+84)\d{9,10}$/)
  OPERATIONS_DELIVERY_STORE_PHONE?: string;

  // Max road distance (km) from the Store to a delivery point, measured by OSRM.
  @Expose()
  @Transform(({ value }: { value: unknown }) => {
    const input = optionalText(value);
    return typeof input === 'string' ? Number(input) : input;
  })
  @IsNumber()
  @IsPositive()
  OPERATIONS_DELIVERY_MAX_ROAD_KM!: number;

  // Max distance (m) between a delivery point and the nearest OSRM road.
  @Expose()
  @Transform(({ value }: { value: unknown }) => {
    const input = optionalText(value);
    return typeof input === 'string' ? Number(input) : input;
  })
  @IsNumber()
  @IsPositive()
  OPERATIONS_DELIVERY_MAX_SNAP_METERS!: number;

  // VietMap Services key. Server-side only; never returned or logged.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(256)
  OPERATIONS_VIETMAP_API_KEY?: string;

  @Expose()
  @Matches(HTTP_URL_PATTERN)
  VIETMAP_BASE_URL!: string;

  @Expose()
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  OPERATIONS_DELIVERY_PAYMENT_CUTOFF?: string;

  @Expose()
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  OPERATIONS_DELIVERY_CONTACT_TIME?: string;

  // Consent policy version the FE must echo (PERSO-001). Default `dev-1` in development only.
  @Expose()
  @EnvNonEmptyText(50)
  OPERATIONS_CONSENT_POLICY_VERSION!: string;

  // Privacy notice version shown at checkout (public policies/current API). Default `dev-1` in development only.
  @Expose()
  @EnvNonEmptyText(50)
  OPERATIONS_PRIVACY_NOTICE_VERSION!: string;

  // Fingerprint capture (PERSO-005..008, D-P-10).
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvNumber(value))
  @IsInt()
  @Min(60)
  @Max(3600)
  OPERATIONS_CAPTURE_SESSION_TTL_SECONDS!: number;

  // Soundwave upload (PERSO-009): lifetime of the presigned PUT URL.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvNumber(value))
  @IsInt()
  @Min(60)
  @Max(3600)
  OPERATIONS_SOUNDWAVE_UPLOAD_TTL_SECONDS!: number;

  // No production default: startup fails when unset outside development.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvNumber(value))
  @IsNumber()
  @Min(0)
  @Max(1000)
  OPERATIONS_CAPTURE_QUALITY_THRESHOLD!: number;

  // Registered device codes. Empty means no device is allowed.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseDeviceCodes(value))
  @IsArray()
  @Matches(DEVICE_CODE_PATTERN, { each: true })
  OPERATIONS_CAPTURE_DEVICE_CODES!: string[];

  // Optional display names (PERSO-047): `esp32-store-01=Quầy 1;esp32-store-02=Quầy 2`.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseDeviceLabels(value))
  @IsObject({
    message:
      'OPERATIONS_CAPTURE_DEVICE_LABELS must be code=Label pairs separated by ";" (label 1..60 chars, no duplicate code)',
  })
  OPERATIONS_CAPTURE_DEVICE_LABELS!: Record<string, string>;

  // MQTT broker (device channel). Optional in development: unset disables MQTT.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_MQTT_URL'))
  @IsString()
  @Matches(MQTT_URL_PATTERN, { message: 'must be an mqtt:// or mqtts:// URL' })
  OPERATIONS_MQTT_URL?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_MQTT_USERNAME'))
  @IsString()
  @MinLength(1)
  OPERATIONS_MQTT_USERNAME?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_MQTT_PASSWORD'))
  @IsString()
  @MinLength(16)
  OPERATIONS_MQTT_PASSWORD?: string;

  // Object storage (Garage S3, D-P-08). Optional in development.
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_OBJECT_STORAGE_ENDPOINT'))
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  OPERATIONS_OBJECT_STORAGE_ENDPOINT?: string;

  // Optional host used only to sign browser-reachable GET URLs (PERSO-026).
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  OPERATIONS_OBJECT_STORAGE_PUBLIC_ENDPOINT?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_OBJECT_STORAGE_REGION'))
  @IsString()
  @MinLength(1)
  OPERATIONS_OBJECT_STORAGE_REGION?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_OBJECT_STORAGE_BUCKET'))
  @IsString()
  @MinLength(1)
  OPERATIONS_OBJECT_STORAGE_BUCKET?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_OBJECT_STORAGE_ACCESS_KEY_ID'))
  @IsString()
  @MinLength(1)
  OPERATIONS_OBJECT_STORAGE_ACCESS_KEY_ID?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_OBJECT_STORAGE_SECRET_ACCESS_KEY'))
  @IsString()
  @MinLength(1)
  OPERATIONS_OBJECT_STORAGE_SECRET_ACCESS_KEY?: string;

  // Python processing worker (PERSO-013, D-P-19). Optional in development: unset makes
  // every processing job fail as transient (the source stays retryable until retries run out).
  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_PROCESSING_WORKER_URL'))
  @IsString()
  @Matches(HTTP_URL_PATTERN, { message: 'must be an absolute http(s) URL' })
  OPERATIONS_PROCESSING_WORKER_URL?: string;

  @Expose()
  @Transform(({ value }: { value: unknown }) => optionalText(value))
  @ValidateIf(presentOrRequired('OPERATIONS_PROCESSING_WORKER_SECRET'))
  @IsString()
  @MinLength(16)
  OPERATIONS_PROCESSING_WORKER_SECRET?: string;

  // AR scannability (docs/plans/archive/personalization-ar-scannability.md A8). Both default to
  // false; turn them on only after worker 1.1.0 is deployed.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvBoolean(value))
  @IsBoolean()
  OPERATIONS_AR_CHECK_ENABLED!: boolean;

  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvBoolean(value))
  @IsBoolean()
  OPERATIONS_AR_TARGET_ENABLED!: boolean;

  // B11 (docs/plans/archive/business-decisions-1209.md WP8): 30-day clock of home deliveries without a
  // valid booking, its daily escalation and the first-run backfill. Defaults to false; with false
  // nothing writes clocks or sends their emails.
  @Expose()
  @Transform(({ value }: { value: unknown }) => parseEnvBoolean(value))
  @IsBoolean()
  OPERATIONS_UNBOOKED_CLOCK_ENABLED!: boolean;
}

export interface OperationsSettings {
  OPERATIONS_PICKUP_QR_SECRET: string | undefined;
  OPERATIONS_PICKUP_QR_TTL_SECONDS: number;
  OPERATIONS_PICKUP_STORE_DAYS: string;
  OPERATIONS_PICKUP_STORE_CLOSE_TIME: string;
  OPERATIONS_DELIVERY_OSRM_BASE_URL?: string;
  OPERATIONS_DELIVERY_STORE_LATITUDE?: number;
  OPERATIONS_DELIVERY_STORE_LONGITUDE?: number;
  OPERATIONS_DELIVERY_STORE_NAME?: string;
  OPERATIONS_DELIVERY_STORE_ADDRESS?: string;
  OPERATIONS_DELIVERY_STORE_PHONE?: string;
  OPERATIONS_DELIVERY_MAX_ROAD_KM: number;
  OPERATIONS_DELIVERY_MAX_SNAP_METERS: number;
  OPERATIONS_VIETMAP_API_KEY?: string;
  VIETMAP_BASE_URL: string;
  OPERATIONS_DELIVERY_PAYMENT_CUTOFF?: string;
  OPERATIONS_DELIVERY_CONTACT_TIME?: string;
  OPERATIONS_CONSENT_POLICY_VERSION: string;
  OPERATIONS_PRIVACY_NOTICE_VERSION: string;
  OPERATIONS_CAPTURE_SESSION_TTL_SECONDS: number;
  OPERATIONS_CAPTURE_QUALITY_THRESHOLD: number;
  OPERATIONS_CAPTURE_DEVICE_CODES: string[];
  OPERATIONS_CAPTURE_DEVICE_LABELS: Record<string, string>;
  OPERATIONS_SOUNDWAVE_UPLOAD_TTL_SECONDS: number;
  OPERATIONS_MQTT_URL: string | undefined;
  OPERATIONS_MQTT_USERNAME: string | undefined;
  OPERATIONS_MQTT_PASSWORD: string | undefined;
  OPERATIONS_OBJECT_STORAGE_ENDPOINT: string | undefined;
  OPERATIONS_OBJECT_STORAGE_PUBLIC_ENDPOINT: string | undefined;
  OPERATIONS_OBJECT_STORAGE_REGION: string | undefined;
  OPERATIONS_OBJECT_STORAGE_BUCKET: string | undefined;
  OPERATIONS_OBJECT_STORAGE_ACCESS_KEY_ID: string | undefined;
  OPERATIONS_OBJECT_STORAGE_SECRET_ACCESS_KEY: string | undefined;
  OPERATIONS_PROCESSING_WORKER_URL: string | undefined;
  OPERATIONS_PROCESSING_WORKER_SECRET: string | undefined;
  OPERATIONS_AR_CHECK_ENABLED: boolean;
  OPERATIONS_AR_TARGET_ENABLED: boolean;
  OPERATIONS_UNBOOKED_CLOCK_ENABLED: boolean;
}

/** Defaults of the `OPERATIONS_*` settings; spread them over the source before validation. */
export function operationsSettingsDefaults(
  source: NodeJS.ProcessEnv | Record<string, unknown>,
): Record<string, unknown> {
  return {
    OPERATIONS_PICKUP_STORE_DAYS: defaultText(
      source.OPERATIONS_PICKUP_STORE_DAYS,
      '1,2,3,4,5,6',
    ),
    OPERATIONS_PICKUP_STORE_CLOSE_TIME: defaultText(
      source.OPERATIONS_PICKUP_STORE_CLOSE_TIME,
      '18:00',
    ),
    OPERATIONS_PICKUP_QR_TTL_SECONDS: defaultText(
      source.OPERATIONS_PICKUP_QR_TTL_SECONDS,
      '300',
    ),
    OPERATIONS_DELIVERY_MAX_ROAD_KM: defaultText(
      source.OPERATIONS_DELIVERY_MAX_ROAD_KM,
      '30',
    ),
    OPERATIONS_DELIVERY_MAX_SNAP_METERS: defaultText(
      source.OPERATIONS_DELIVERY_MAX_SNAP_METERS,
      '500',
    ),
    OPERATIONS_CONSENT_POLICY_VERSION:
      source.NODE_ENV === 'development'
        ? defaultText(source.OPERATIONS_CONSENT_POLICY_VERSION, 'dev-1')
        : source.OPERATIONS_CONSENT_POLICY_VERSION,
    OPERATIONS_PRIVACY_NOTICE_VERSION:
      source.NODE_ENV === 'development'
        ? defaultText(source.OPERATIONS_PRIVACY_NOTICE_VERSION, 'dev-1')
        : source.OPERATIONS_PRIVACY_NOTICE_VERSION,
    OPERATIONS_CAPTURE_SESSION_TTL_SECONDS: defaultText(
      source.OPERATIONS_CAPTURE_SESSION_TTL_SECONDS,
      '900',
    ),
    OPERATIONS_SOUNDWAVE_UPLOAD_TTL_SECONDS: defaultText(
      source.OPERATIONS_SOUNDWAVE_UPLOAD_TTL_SECONDS,
      '600',
    ),
    OPERATIONS_AR_CHECK_ENABLED: defaultText(
      source.OPERATIONS_AR_CHECK_ENABLED,
      'false',
    ),
    OPERATIONS_AR_TARGET_ENABLED: defaultText(
      source.OPERATIONS_AR_TARGET_ENABLED,
      'false',
    ),
    VIETMAP_BASE_URL: defaultText(
      source.VIETMAP_BASE_URL,
      'https://maps.vietmap.vn/api',
    ),
    OPERATIONS_UNBOOKED_CLOCK_ENABLED: defaultText(
      source.OPERATIONS_UNBOOKED_CLOCK_ENABLED,
      'false',
    ),
    OPERATIONS_CAPTURE_QUALITY_THRESHOLD:
      source.NODE_ENV === 'development'
        ? defaultText(source.OPERATIONS_CAPTURE_QUALITY_THRESHOLD, '50')
        : source.OPERATIONS_CAPTURE_QUALITY_THRESHOLD,
  };
}

/** Checks the groups that must be set together and returns only the `OPERATIONS_*` settings. */
export function readOperationsSettings(
  validated: OperationsSettingsEnvironment,
): OperationsSettings {
  assertMqttCredentialsTogether(validated);
  assertProcessingWorkerTogether(validated);
  return {
    OPERATIONS_PICKUP_QR_SECRET: validated.OPERATIONS_PICKUP_QR_SECRET,
    OPERATIONS_PICKUP_STORE_DAYS: validated.OPERATIONS_PICKUP_STORE_DAYS,
    OPERATIONS_DELIVERY_OSRM_BASE_URL:
      validated.OPERATIONS_DELIVERY_OSRM_BASE_URL,
    OPERATIONS_DELIVERY_STORE_LATITUDE:
      validated.OPERATIONS_DELIVERY_STORE_LATITUDE,
    OPERATIONS_DELIVERY_STORE_LONGITUDE:
      validated.OPERATIONS_DELIVERY_STORE_LONGITUDE,
    OPERATIONS_DELIVERY_STORE_NAME: validated.OPERATIONS_DELIVERY_STORE_NAME,
    OPERATIONS_DELIVERY_STORE_ADDRESS:
      validated.OPERATIONS_DELIVERY_STORE_ADDRESS,
    OPERATIONS_DELIVERY_STORE_PHONE: validated.OPERATIONS_DELIVERY_STORE_PHONE,
    OPERATIONS_DELIVERY_MAX_ROAD_KM: validated.OPERATIONS_DELIVERY_MAX_ROAD_KM,
    OPERATIONS_DELIVERY_MAX_SNAP_METERS:
      validated.OPERATIONS_DELIVERY_MAX_SNAP_METERS,
    OPERATIONS_VIETMAP_API_KEY: validated.OPERATIONS_VIETMAP_API_KEY,
    VIETMAP_BASE_URL: validated.VIETMAP_BASE_URL,
    OPERATIONS_DELIVERY_PAYMENT_CUTOFF:
      validated.OPERATIONS_DELIVERY_PAYMENT_CUTOFF,
    OPERATIONS_DELIVERY_CONTACT_TIME:
      validated.OPERATIONS_DELIVERY_CONTACT_TIME,
    OPERATIONS_PICKUP_STORE_CLOSE_TIME:
      validated.OPERATIONS_PICKUP_STORE_CLOSE_TIME,
    OPERATIONS_PICKUP_QR_TTL_SECONDS:
      validated.OPERATIONS_PICKUP_QR_TTL_SECONDS,
    OPERATIONS_CONSENT_POLICY_VERSION:
      validated.OPERATIONS_CONSENT_POLICY_VERSION,
    OPERATIONS_PRIVACY_NOTICE_VERSION:
      validated.OPERATIONS_PRIVACY_NOTICE_VERSION,
    OPERATIONS_CAPTURE_SESSION_TTL_SECONDS:
      validated.OPERATIONS_CAPTURE_SESSION_TTL_SECONDS,
    OPERATIONS_CAPTURE_QUALITY_THRESHOLD:
      validated.OPERATIONS_CAPTURE_QUALITY_THRESHOLD,
    OPERATIONS_CAPTURE_DEVICE_CODES: validated.OPERATIONS_CAPTURE_DEVICE_CODES,
    OPERATIONS_CAPTURE_DEVICE_LABELS:
      validated.OPERATIONS_CAPTURE_DEVICE_LABELS,
    OPERATIONS_SOUNDWAVE_UPLOAD_TTL_SECONDS:
      validated.OPERATIONS_SOUNDWAVE_UPLOAD_TTL_SECONDS,
    OPERATIONS_MQTT_URL: validated.OPERATIONS_MQTT_URL,
    OPERATIONS_MQTT_USERNAME: validated.OPERATIONS_MQTT_USERNAME,
    OPERATIONS_MQTT_PASSWORD: validated.OPERATIONS_MQTT_PASSWORD,
    OPERATIONS_OBJECT_STORAGE_ENDPOINT:
      validated.OPERATIONS_OBJECT_STORAGE_ENDPOINT,
    OPERATIONS_OBJECT_STORAGE_PUBLIC_ENDPOINT:
      validated.OPERATIONS_OBJECT_STORAGE_PUBLIC_ENDPOINT,
    OPERATIONS_OBJECT_STORAGE_REGION:
      validated.OPERATIONS_OBJECT_STORAGE_REGION,
    OPERATIONS_OBJECT_STORAGE_BUCKET:
      validated.OPERATIONS_OBJECT_STORAGE_BUCKET,
    OPERATIONS_OBJECT_STORAGE_ACCESS_KEY_ID:
      validated.OPERATIONS_OBJECT_STORAGE_ACCESS_KEY_ID,
    OPERATIONS_OBJECT_STORAGE_SECRET_ACCESS_KEY:
      validated.OPERATIONS_OBJECT_STORAGE_SECRET_ACCESS_KEY,
    OPERATIONS_PROCESSING_WORKER_URL:
      validated.OPERATIONS_PROCESSING_WORKER_URL,
    OPERATIONS_PROCESSING_WORKER_SECRET:
      validated.OPERATIONS_PROCESSING_WORKER_SECRET,
    OPERATIONS_AR_CHECK_ENABLED: validated.OPERATIONS_AR_CHECK_ENABLED,
    OPERATIONS_AR_TARGET_ENABLED: validated.OPERATIONS_AR_TARGET_ENABLED,
    OPERATIONS_UNBOOKED_CLOCK_ENABLED:
      validated.OPERATIONS_UNBOOKED_CLOCK_ENABLED,
  };
}

/** In development MQTT is all-or-nothing, so a half-set broker config is not silently ignored. */
function assertMqttCredentialsTogether(
  env: OperationsSettingsEnvironment,
): void {
  const present = [
    env.OPERATIONS_MQTT_URL,
    env.OPERATIONS_MQTT_USERNAME,
    env.OPERATIONS_MQTT_PASSWORD,
  ].filter((value) => value !== undefined).length;
  if (present !== 0 && present !== 3) {
    throw new Error(
      'Environment validation failed: OPERATIONS_MQTT_URL, OPERATIONS_MQTT_USERNAME and OPERATIONS_MQTT_PASSWORD must be set together',
    );
  }
}

/** In development the worker URL and secret are all-or-nothing. */
function assertProcessingWorkerTogether(
  env: OperationsSettingsEnvironment,
): void {
  const urlSet = env.OPERATIONS_PROCESSING_WORKER_URL !== undefined;
  const secretSet = env.OPERATIONS_PROCESSING_WORKER_SECRET !== undefined;
  if (urlSet !== secretSet) {
    throw new Error(
      'Environment validation failed: OPERATIONS_PROCESSING_WORKER_URL and OPERATIONS_PROCESSING_WORKER_SECRET must be set together',
    );
  }
}

/** The `commerce.*` config keys fed by the `OPERATIONS_*` settings. */
export function toOperationsSettingsConfig(env: OperationsSettings) {
  return {
    pickupQrSecret: env.OPERATIONS_PICKUP_QR_SECRET,
    pickupStoreDays: env.OPERATIONS_PICKUP_STORE_DAYS,
    deliveryRouting: {
      osrmBaseUrl: env.OPERATIONS_DELIVERY_OSRM_BASE_URL,
      storeLatitude: env.OPERATIONS_DELIVERY_STORE_LATITUDE,
      storeLongitude: env.OPERATIONS_DELIVERY_STORE_LONGITUDE,
      storeName: env.OPERATIONS_DELIVERY_STORE_NAME,
      storeAddress: env.OPERATIONS_DELIVERY_STORE_ADDRESS,
      storePhone: env.OPERATIONS_DELIVERY_STORE_PHONE,
      maxRoadKm: env.OPERATIONS_DELIVERY_MAX_ROAD_KM,
      maxSnapMeters: env.OPERATIONS_DELIVERY_MAX_SNAP_METERS,
      paymentCutoff: env.OPERATIONS_DELIVERY_PAYMENT_CUTOFF,
      contactTime: env.OPERATIONS_DELIVERY_CONTACT_TIME,
    },
    vietmapApiKey: env.OPERATIONS_VIETMAP_API_KEY,
    vietmapBaseUrl: env.VIETMAP_BASE_URL,
    pickupStoreCloseTime: env.OPERATIONS_PICKUP_STORE_CLOSE_TIME,
    pickupQrTtlSeconds: env.OPERATIONS_PICKUP_QR_TTL_SECONDS,
    consentPolicyVersion: env.OPERATIONS_CONSENT_POLICY_VERSION,
    privacyNoticeVersion: env.OPERATIONS_PRIVACY_NOTICE_VERSION,
    captureSessionTtlSeconds: env.OPERATIONS_CAPTURE_SESSION_TTL_SECONDS,
    captureQualityThreshold: env.OPERATIONS_CAPTURE_QUALITY_THRESHOLD,
    captureDeviceCodes: env.OPERATIONS_CAPTURE_DEVICE_CODES,
    captureDeviceLabels: env.OPERATIONS_CAPTURE_DEVICE_LABELS,
    soundwaveUploadTtlSeconds: env.OPERATIONS_SOUNDWAVE_UPLOAD_TTL_SECONDS,
    mqttUrl: env.OPERATIONS_MQTT_URL,
    mqttUsername: env.OPERATIONS_MQTT_USERNAME,
    mqttPassword: env.OPERATIONS_MQTT_PASSWORD,
    objectStorageEndpoint: env.OPERATIONS_OBJECT_STORAGE_ENDPOINT,
    objectStoragePublicEndpoint: env.OPERATIONS_OBJECT_STORAGE_PUBLIC_ENDPOINT,
    objectStorageRegion: env.OPERATIONS_OBJECT_STORAGE_REGION,
    objectStorageBucket: env.OPERATIONS_OBJECT_STORAGE_BUCKET,
    objectStorageAccessKeyId: env.OPERATIONS_OBJECT_STORAGE_ACCESS_KEY_ID,
    objectStorageSecretAccessKey:
      env.OPERATIONS_OBJECT_STORAGE_SECRET_ACCESS_KEY,
    processingWorkerUrl: env.OPERATIONS_PROCESSING_WORKER_URL,
    processingWorkerSecret: env.OPERATIONS_PROCESSING_WORKER_SECRET,
    arCheckEnabled: env.OPERATIONS_AR_CHECK_ENABLED,
    arTargetEnabled: env.OPERATIONS_AR_TARGET_ENABLED,
    unbookedClockEnabled: env.OPERATIONS_UNBOOKED_CLOCK_ENABLED,
  };
}

function defaultText(value: unknown, fallback: string): unknown {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return value;
}
