import { BadRequestException, Injectable } from '@nestjs/common';
import type { ArFrameMatch, MatchArFrameRequest } from '@app/contracts';
import { ArFrameScanService } from '../../shared/source-processing/application/ar-frame-scan.service';
import { isArTargetPngKey } from './ar-target-key';
import { ArTargetReason } from './get-ar-target-urls.use-case';

/**
 * AR scan (2026-12-11, Kiệt). Internal (Experience, with the AR targets of the cards that may be
 * scanned). Only ring AR target keys are accepted, so this cannot be used to probe other objects.
 */
@Injectable()
export class MatchArFrameUseCase {
  constructor(private readonly scanner: ArFrameScanService) {}

  async execute(request: MatchArFrameRequest): Promise<ArFrameMatch> {
    const targets = (request.targets ?? []).map((target) => {
      if (!isArTargetPngKey(target.arTargetAssetKey)) {
        throw new BadRequestException(ArTargetReason.INVALID_AR_TARGET_KEY);
      }
      return { id: target.id, key: target.arTargetAssetKey };
    });
    return this.scanner.scan(request.frame, targets);
  }
}
