import { Inject, Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import {
  ENGRAVING_REASONS,
  type ListSoundwaveStylesResponse,
} from '@app/contracts';
import { WAVE_STYLES, type WaveStyles } from './wave-styles.port';

const CACHE_MS = 10 * 60 * 1000;

/**
 * The list almost never changes, so it is asked once in ten minutes, and an old answer is better
 * than none.
 */
@Injectable()
export class WaveStylesUseCase {
  private readonly logger = new Logger(WaveStylesUseCase.name);
  private known?: ListSoundwaveStylesResponse;
  private freshUntil = 0;
  private running?: Promise<ListSoundwaveStylesResponse>;

  constructor(@Inject(WAVE_STYLES) private readonly styles: WaveStyles) {}

  async list(): Promise<ListSoundwaveStylesResponse> {
    if (this.known && Date.now() < this.freshUntil) return this.known;
    this.running ??= this.refresh().finally(() => {
      this.running = undefined;
    });
    try {
      return await this.running;
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`The sound wave styles were not read (${reason})`);
      if (this.known) return this.known;
      throw new RpcException({
        code: GrpcStatus.UNAVAILABLE,
        message: ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      });
    }
  }

  private async refresh(): Promise<ListSoundwaveStylesResponse> {
    this.known = await this.styles.list();
    this.freshUntil = Date.now() + CACHE_MS;
    return this.known;
  }
}
