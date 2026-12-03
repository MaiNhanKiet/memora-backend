import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  RetrySourceProcessingRequest,
  SourceProcessing,
} from '@app/contracts';
import {
  SOURCE_PROCESSING_TRIGGER,
  type SourceProcessingTrigger,
} from '../../shared/source-processing/source-processing.port';
import {
  ORDER_SOURCES_REPOSITORY,
  type OrderSourcesRepository,
} from './order-sources.repository';
import { sourceErrors, SourceReason } from './sources.errors';

export const FINGERPRINT_RETRY_LIMIT = 3;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * PERSO-040. Store staff re-run the processing of a failed fingerprint source on the same
 * stored image (for a temporary worker failure). A bad image needs a new capture session,
 * which is allowed once the source is PROCESSING_FAILED. The consent must still be ACCEPTED.
 */
@Injectable()
export class RetryFingerprintProcessingUseCase {
  private readonly logger = new Logger(RetryFingerprintProcessingUseCase.name);

  constructor(
    @Inject(ORDER_SOURCES_REPOSITORY)
    private readonly sources: OrderSourcesRepository,
    @Inject(SOURCE_PROCESSING_TRIGGER)
    private readonly processing: SourceProcessingTrigger,
  ) {}

  async execute(
    request: RetrySourceProcessingRequest,
  ): Promise<SourceProcessing> {
    requireUserActor(parseVerifiedActor(request.actor));
    if (typeof request.sourceId !== 'string' || !UUID.test(request.sourceId)) {
      throw sourceErrors.invalid(SourceReason.INVALID_SOURCE_ID);
    }
    const sourceId = request.sourceId.toLowerCase();
    const outcome = await this.sources.retryFailedFingerprint(
      sourceId,
      FINGERPRINT_RETRY_LIMIT,
    );
    switch (outcome.kind) {
      case 'NOT_FOUND':
        throw sourceErrors.notFound(SourceReason.SOURCE_NOT_FOUND);
      case 'NOT_RETRYABLE':
        throw sourceErrors.conflict(SourceReason.SOURCE_NOT_READY);
      case 'CONSENT_NOT_ACCEPTED':
        throw sourceErrors.conflict(SourceReason.CONSENT_NOT_ACCEPTED);
      case 'CAPTURE_SESSION_OPEN':
        throw sourceErrors.conflict(SourceReason.SESSION_ALREADY_OPEN);
      case 'LIMIT_REACHED':
        throw sourceErrors.conflict(SourceReason.RETRY_LIMIT_REACHED);
      case 'QUEUED':
        break;
    }
    try {
      await this.processing.enqueue(sourceId, outcome.revision);
    } catch (error: unknown) {
      this.logger.warn(
        `Processing was not queued for source ${sourceId}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
    return { sourceId, sourceType: 'FINGERPRINT', status: 'ACCEPTED' };
  }
}
