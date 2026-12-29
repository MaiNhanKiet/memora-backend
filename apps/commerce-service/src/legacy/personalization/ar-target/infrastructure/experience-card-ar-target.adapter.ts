import { Inject, Injectable } from '@nestjs/common';
import type { OutboundGrpcConnection } from '@app/common';
import { MEMORY_SERVICE_NAME } from '@app/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.module';
import type { OldMemoryServiceClient } from '../../../shared/experience-grpc/old-memory.client';
import type { CardArTargetPort } from '../application/ring-ar-target.port';

const EXPERIENCE_RPC_TIMEOUT_MS = 5_000;

/** Operations -> Experience `MemoryService.SetCardArTarget` (same connection as the activation adapter). */
@Injectable()
export class ExperienceCardArTargetAdapter implements CardArTargetPort {
  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly experience: OutboundGrpcConnection,
  ) {}

  get isConfigured(): boolean {
    return this.experience.isConfigured;
  }

  async setArTarget(
    ringItemId: string,
    targetPngKey: string,
  ): Promise<boolean> {
    const response = await firstValueFrom(
      this.experience
        .service<OldMemoryServiceClient>(MEMORY_SERVICE_NAME)
        .setCardArTarget(
          { ringItemId, arTargetAssetKey: targetPngKey },
          this.experience.metadata(),
        )
        .pipe(timeout(EXPERIENCE_RPC_TIMEOUT_MS)),
    );
    return response.updated;
  }
}
