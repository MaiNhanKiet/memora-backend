import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  QUOTE_REASONS,
  type EngravingWave,
  type QuoteWaveRequest,
} from '@app/contracts';
import { SoundWaves } from '../../../shared/engraving-sources/sound-waves';
import { requireRequest } from './quote-lookup';
import { QUOTE_REPOSITORY, type QuoteRepository } from './quote.repository';

/**
 * What a Jeweler or a Manager sees of a sound wave: the drawing, never the recording it is made from
 * (PER-09). The Gateway has checked that the actor has one of their permissions.
 */
@Injectable()
export class QuoteWaveUseCase {
  constructor(
    @Inject(QUOTE_REPOSITORY) private readonly quotes: QuoteRepository,
    private readonly waves: SoundWaves,
  ) {}

  async draw({
    actor,
    requestId,
    zoneCode,
  }: QuoteWaveRequest): Promise<EngravingWave> {
    requireUserActor(parseVerifiedActor(actor));
    const { ring, customer } = await requireRequest(this.quotes, requestId);
    const engraving = ring.engravings.find(
      (item) => item.zoneCode === zoneCode,
    );
    if (
      engraving?.engravingType !== 'SOUNDWAVE' ||
      engraving.engravingSourceId === undefined
    ) {
      throw new NotFoundException(QUOTE_REASONS.WAVE_NOT_FOUND);
    }
    return this.waves.draw({
      customerId: customer.userId,
      sourceId: engraving.engravingSourceId,
      style: engraving.style,
      segmentStartMs: engraving.segmentStartMs,
    });
  }
}
