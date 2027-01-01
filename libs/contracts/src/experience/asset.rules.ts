import type { PermissionCode } from '../iam/permissions';

/** `platform.assets.asset_type`. */
export const ASSET_TYPES = [
  'IMAGE',
  'MODEL_3D',
  'AUDIO',
  'FINGERPRINT',
  'ARTWORK',
  'DOCUMENT',
] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

/**
 * Types a person may send to `POST /assets/uploads`. FINGERPRINT comes only from the store
 * device (PER-03) and ARTWORK only from the system.
 */
export const UPLOADABLE_ASSET_TYPES = [
  'IMAGE',
  'MODEL_3D',
  'AUDIO',
  'DOCUMENT',
] as const satisfies readonly AssetType[];
export type UploadableAssetType = (typeof UPLOADABLE_ASSET_TYPES)[number];

const MB = 1024 * 1024;

export interface AssetUploadRule {
  /** MIME type to file extension. */
  readonly mimeTypes: Readonly<Record<string, string>>;
  readonly maxBytes: number;
  /** Undefined: any signed-in user. Checked by the Gateway. */
  readonly permission?: PermissionCode;
  /** A public file also needs `catalog.manage`. */
  readonly mayBePublic: boolean;
}

export const ASSET_UPLOAD_RULES: Readonly<
  Record<UploadableAssetType, AssetUploadRule>
> = {
  IMAGE: {
    mimeTypes: {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    },
    maxBytes: 10 * MB,
    mayBePublic: true,
  },
  MODEL_3D: {
    mimeTypes: { 'model/gltf-binary': 'glb' },
    maxBytes: 25 * MB,
    permission: 'catalog.manage',
    mayBePublic: true,
  },
  AUDIO: {
    mimeTypes: {
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/wav': 'wav',
      'audio/webm': 'webm',
      'audio/ogg': 'ogg',
    },
    maxBytes: 10 * MB,
    permission: 'source.manage',
    mayBePublic: false,
  },
  DOCUMENT: {
    mimeTypes: {
      'application/pdf': 'pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        'docx',
      'text/plain': 'txt',
      'text/markdown': 'md',
    },
    maxBytes: 20 * MB,
    permission: 'knowledge.manage',
    mayBePublic: false,
  },
};

/**
 * Also what other services store. The Gateway never uses it: a person cannot send an artwork or a
 * fingerprint.
 */
export const SERVICE_UPLOAD_RULES: Readonly<
  Partial<Record<string, AssetUploadRule>>
> = {
  ...ASSET_UPLOAD_RULES,
  ARTWORK: {
    mimeTypes: { 'image/svg+xml': 'svg' },
    maxBytes: 2 * MB,
    mayBePublic: false,
  },
  /** As the device sent it, and cleaned. */
  FINGERPRINT: {
    mimeTypes: { 'image/bmp': 'bmp', 'image/png': 'png' },
    maxBytes: 4 * MB,
    mayBePublic: false,
  },
};

export const ASSET_FILE_NAME_MAX_LENGTH = 200;

/** Why an upload request cannot be accepted, or undefined. */
export function assetUploadProblem(
  input: {
    readonly assetType: string;
    readonly mimeType: string;
    readonly sizeBytes: number;
    readonly isPrivate: boolean;
  },
  rules: Readonly<
    Partial<Record<string, AssetUploadRule>>
  > = ASSET_UPLOAD_RULES,
): string | undefined {
  const rule = Object.hasOwn(rules, input.assetType)
    ? rules[input.assetType]
    : undefined;
  if (!rule) {
    return `assetType must be one of ${Object.keys(rules).join(', ')}`;
  }
  if (!Object.hasOwn(rule.mimeTypes, input.mimeType)) {
    return `mimeType of ${input.assetType} must be one of ${Object.keys(rule.mimeTypes).join(', ')}`;
  }
  if (
    !Number.isSafeInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > rule.maxBytes
  ) {
    return `sizeBytes of ${input.assetType} must be from 1 to ${rule.maxBytes}`;
  }
  if (!input.isPrivate && !rule.mayBePublic) {
    return `${input.assetType} is always private`;
  }
  return undefined;
}

export function isUploadableAssetType(
  value: string,
): value is UploadableAssetType {
  return (UPLOADABLE_ASSET_TYPES as readonly string[]).includes(value);
}
