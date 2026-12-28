import type { RingEngraving, RingEngravings } from '@app/contracts';
import { toFileDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import type {
  RingEngravingDto,
  RingEngravingsDto,
} from '../dto/ring-engravings.response.dto';

export function toRingEngravingsDto(ring: RingEngravings): RingEngravingsDto {
  return {
    ringItemId: ring.ringItemId,
    engravings: (ring.engravings ?? []).map(toRingEngravingDto),
    engravingToken: ring.engravingToken ?? null,
    readyToAssign: ring.readyToAssign ?? false,
  };
}

function toRingEngravingDto(engraving: RingEngraving): RingEngravingDto {
  const { engravingType, artwork } = engraving;
  return {
    engravingId: engraving.engravingId,
    engravingType,
    zoneCode: engraving.zoneCode,
    status: engraving.status,
    nextStep: engraving.nextStep ?? null,
    text: engraving.text,
    font: engraving.font,
    heightMm: engraving.heightMm,
    style: engraving.style,
    segmentStartMs: engraving.segmentStartMs,
    ...(engravingType !== 'TEXT' && {
      sourceId: engraving.sourceId ?? null,
      sourceName: engraving.sourceName ?? null,
    }),
    artwork: artwork ? toFileDto(artwork) : null,
    confirmedAt: engraving.confirmedAt ?? null,
  };
}
