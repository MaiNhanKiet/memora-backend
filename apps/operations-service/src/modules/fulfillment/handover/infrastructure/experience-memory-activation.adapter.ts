import { Inject, Injectable } from '@nestjs/common';
import type { OutboundGrpcConnection } from '@app/common';
import {
  MEMORY_SERVICE_NAME,
  type ActivateMemoryAfterHandoverRequest,
  type MemoryServiceClient,
} from '@app/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { EXPERIENCE_GRPC } from '../../../shared/experience-grpc/experience-grpc.module';

@Injectable()
export class ExperienceMemoryActivationAdapter {
  constructor(
    @Inject(EXPERIENCE_GRPC)
    private readonly experience: OutboundGrpcConnection,
  ) {}

  get isConfigured(): boolean {
    return this.experience.isConfigured;
  }

  activate(request: ActivateMemoryAfterHandoverRequest) {
    return firstValueFrom(
      this.experience
        .service<MemoryServiceClient>(MEMORY_SERVICE_NAME)
        .activateMemoryAfterHandover(request, this.experience.metadata())
        .pipe(timeout(5000)),
    );
  }
}
