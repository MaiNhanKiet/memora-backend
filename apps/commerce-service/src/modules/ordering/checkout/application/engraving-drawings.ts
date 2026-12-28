import { BadRequestException, Injectable } from '@nestjs/common';
import { ENGRAVING_REASONS } from '@app/contracts';
import type { CartLine } from '../../../shared/cart-rings/cart-line';
import { SoundWaves } from '../../../shared/engraving-sources/sound-waves';
import {
  DEFAULT_TEXT_HEIGHT_MM,
  drawText,
} from '../../../shared/engraving-text/draw-text';
import { engravingFont } from '../../../shared/engraving-text/engraving-fonts';
import type { Engraving } from '../../../shared/ring-designs/design-config';
import type { DrawnLine } from '../domain/drawn-engraving';

/** Every engraving exactly as it will be engraved. */
@Injectable()
export class EngravingDrawings {
  constructor(private readonly waves: SoundWaves) {}

  /** The lines must have no issues. One wave after the other: the worker draws one at a time. */
  async draw(
    customerId: string,
    lines: readonly CartLine[],
  ): Promise<DrawnLine[]> {
    const drawn: DrawnLine[] = [];
    for (const line of lines) {
      const engravings: { engraving: Engraving; svg?: string }[] = [];
      for (const engraving of line.engravings ?? []) {
        const svg = await this.svgOf(customerId, engraving);
        engravings.push({ engraving, svg });
      }
      drawn.push({ line, engravings });
    }
    return drawn;
  }

  private async svgOf(
    customerId: string,
    engraving: Engraving,
  ): Promise<string | undefined> {
    if (engraving.engravingType === 'TEXT') {
      const { text, font: name, heightMm = DEFAULT_TEXT_HEIGHT_MM } = engraving;
      const font = engravingFont(name);
      if (!font) throw new BadRequestException(ENGRAVING_REASONS.FONT_UNKNOWN);
      return drawText(text, font, heightMm);
    }
    if (
      engraving.engravingType === 'FINGERPRINT' ||
      engraving.engravingSourceId === undefined
    ) {
      return undefined;
    }
    const { engravingSourceId: sourceId, style, segmentStartMs } = engraving;
    const wave = await this.waves.draw({
      customerId,
      sourceId,
      style,
      segmentStartMs,
    });
    return wave.svg;
  }
}
