import type { EngravingSource } from '@app/contracts';
import type { EngravingSourceDto } from '../dto/engraving-sources.dto';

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
  };
}
