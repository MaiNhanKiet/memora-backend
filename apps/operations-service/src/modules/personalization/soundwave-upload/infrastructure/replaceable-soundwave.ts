import { readWavecodeState } from '../../shared/source-processing/application/wavecode-state';

export interface LinkedSource {
  readonly source_type: string;
  readonly status: string;
  readonly metadata_json: unknown;
}

/**
 * The customer may upload another recording while the linked one failed processing, or is
 * ready but its wavecode style is not accepted yet (PERSO-034 makes it final). A source that
 * is waiting for or in processing is not replaced.
 */
export function isReplaceableSoundwave(source: LinkedSource): boolean {
  if (source.source_type !== 'SOUNDWAVE') {
    return false;
  }
  if (source.status === 'PROCESSING_FAILED') {
    return true;
  }
  if (source.status !== 'READY') {
    return false;
  }
  const metadata =
    typeof source.metadata_json === 'object' &&
    source.metadata_json !== null &&
    !Array.isArray(source.metadata_json)
      ? (source.metadata_json as Record<string, unknown>)
      : {};
  return readWavecodeState(metadata)?.acceptedStyle === undefined;
}

export interface SourceFiles {
  readonly raw_asset_key: string | null;
  readonly processed_asset_key: string | null;
  readonly vector_asset_key: string | null;
  readonly metadata_json: unknown;
}

/** Every object of a replaced recording: audio, segment, manifest and wavecode files. */
export function soundwaveObjectKeys(source: SourceFiles): string[] {
  const metadata =
    typeof source.metadata_json === 'object' &&
    source.metadata_json !== null &&
    !Array.isArray(source.metadata_json)
      ? (source.metadata_json as Record<string, unknown>)
      : {};
  const styles = Object.values(readWavecodeState(metadata)?.styles ?? {});
  const keys = [
    source.raw_asset_key,
    source.processed_asset_key,
    source.vector_asset_key,
    metadata.audioSegmentKey,
    ...styles.flatMap((style) => [style.svgKey, style.pngKey]),
  ].filter((key): key is string => typeof key === 'string' && key !== '');
  return [...new Set(keys)];
}
