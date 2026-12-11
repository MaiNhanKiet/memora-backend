import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AR_FRAME_MAX_BYTES,
  AR_FRAME_MAX_TARGETS,
  type ArFrameMatch,
} from '@app/contracts';
import {
  PROCESSING_WORKER_PORT,
  ProcessingWorkerError,
  type ArScanTarget,
  type ProcessingWorkerPort,
} from './processing-worker.port';

export const ArScanReason = {
  AR_FRAME_INVALID: 'AR_FRAME_INVALID',
  AR_FRAME_TOO_LARGE: 'AR_FRAME_TOO_LARGE',
  AR_FRAME_UNREADABLE: 'AR_FRAME_UNREADABLE',
  AR_SCAN_TARGETS_INVALID: 'AR_SCAN_TARGETS_INVALID',
  AR_SCAN_UNAVAILABLE: 'AR_SCAN_UNAVAILABLE',
} as const;

const TARGET_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * AR scan (2026-12-11, Kiệt): one camera frame against reference images through the worker's
 * `/v1/ar/scan` (same matcher as the AR check). The caller decides which keys may be scanned; the
 * frame only passes through memory, it is never stored nor logged.
 */
@Injectable()
export class ArFrameScanService {
  private readonly logger = new Logger(ArFrameScanService.name);

  constructor(
    @Inject(PROCESSING_WORKER_PORT)
    private readonly worker: ProcessingWorkerPort,
  ) {}

  async scan(
    frame: Uint8Array | undefined,
    targets: readonly ArScanTarget[],
  ): Promise<ArFrameMatch> {
    if (!(frame instanceof Uint8Array) || frame.byteLength === 0) {
      throw new BadRequestException(ArScanReason.AR_FRAME_INVALID);
    }
    if (frame.byteLength > AR_FRAME_MAX_BYTES) {
      throw new BadRequestException(ArScanReason.AR_FRAME_TOO_LARGE);
    }
    if (
      targets.length === 0 ||
      targets.length > AR_FRAME_MAX_TARGETS ||
      !targets.every((target) => TARGET_ID.test(target.id))
    ) {
      throw new BadRequestException(ArScanReason.AR_SCAN_TARGETS_INVALID);
    }
    try {
      const result = await this.worker.scanArFrame({
        frameBase64: Buffer.from(frame).toString('base64'),
        targets,
      });
      return {
        matched: result.matched,
        ...(result.matched
          ? {
              targetId: result.targetId,
              confidence: result.confidence,
              inliers: result.inliers,
              correlation: result.correlation,
            }
          : {}),
        quad: result.matched ? (result.quad ?? []).flat() : [],
        frameWidth: result.frameWidth,
        frameHeight: result.frameHeight,
        checkerVersion: result.checkerVersion,
      };
    } catch (error: unknown) {
      if (error instanceof ProcessingWorkerError && error.kind === 'DATA') {
        if (error.failureCode === 'FRAME_TOO_LARGE') {
          throw new BadRequestException(ArScanReason.AR_FRAME_TOO_LARGE);
        }
        if (error.failureCode === 'IMAGE_UNREADABLE') {
          throw new BadRequestException(ArScanReason.AR_FRAME_UNREADABLE);
        }
      }
      this.logger.warn(
        `AR scan failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(ArScanReason.AR_SCAN_UNAVAILABLE);
    }
  }
}
