import type { EngravingSource, EngravingWave } from '@app/contracts';
import type { EngravingSourceDto } from '../dto/engraving-sources.dto';
import type { EngravingWaveDto } from '../dto/engraving-wave.dto';

export function toEngravingSourceDto(
  source: EngravingSource,
): EngravingSourceDto {
  return {
    sourceId: source.sourceId,
    sourceType: source.sourceType,
    name: source.name,
    assetId: source.assetId ?? null,
    consentVersion: source.consentVersion,
    consentedAt: source.consentedAt,
    createdAt: source.createdAt,
    durationMs: source.durationMs,
  };
}

export function toEngravingWaveDto(wave: EngravingWave): EngravingWaveDto {
  return {
    svg: wave.svg,
    style: wave.style,
    // Zero does not travel over gRPC.
    segmentStartMs: wave.segmentStartMs ?? 0,
  };
}
