import type { AssetType } from '@app/contracts';

const PLURAL: Readonly<Record<AssetType, string>> = {
  IMAGE: 'images',
  MODEL_3D: 'models',
  AUDIO: 'audio',
  FINGERPRINT: 'fingerprints',
  ARTWORK: 'artworks',
  DOCUMENT: 'documents',
};
const NAME_MAX_LENGTH = 80;

/**
 * Where a file lies in the bucket. Only the store sends public files and documents: they keep a
 * readable name. The name of any other file may say something about a person, so it is left out, also
 * of a document about one customer.
 */
export function assetStorageKey(file: {
  readonly id: string;
  readonly assetType: AssetType;
  readonly isPrivate: boolean;
  readonly isPersonal?: boolean;
  readonly fileName: string;
  readonly extension: string;
  readonly createdAt: Date;
}): string {
  const { id, assetType, isPrivate, extension } = file;
  const readable = `${readableName(file.fileName)}--${id.slice(0, 8)}.${extension}`;
  if (assetType === 'DOCUMENT' && !file.isPersonal)
    return `documents/${readable}`;
  if (!isPrivate) return `shop/${PLURAL[assetType]}/${readable}`;
  return `private/${PLURAL[assetType]}/${file.createdAt.getUTCFullYear()}/${id}.${extension}`;
}

/** Letters, digits, `_` and `-` only: the name is part of a link. */
function readableName(fileName: string): string {
  const name = fileName
    .replace(/\.[^.]*$/, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9_]+/g, '-')
    .slice(0, NAME_MAX_LENGTH)
    .replace(/^-+|-+$/g, '');
  return name === '' ? 'file' : name;
}
