import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  RING_MEMORY_SERVICE_NAME,
  type RingMemoriesRequest,
  type RingMemoriesResponse,
  type RingMemoryStatesResponse,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { RingMemoriesUseCases } from '../application/ring-memories.use-cases';

/** Only commerce-service calls it. */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class RingMemoryGrpcController {
  constructor(private readonly memories: RingMemoriesUseCases) {}

  @GrpcMethod(RING_MEMORY_SERVICE_NAME, 'CreateRingMemories')
  createRingMemories(
    request: RingMemoriesRequest,
  ): Promise<RingMemoriesResponse> {
    return this.memories.create(request);
  }

  @GrpcMethod(RING_MEMORY_SERVICE_NAME, 'ActivateRingMemories')
  activateRingMemories(
    request: RingMemoriesRequest,
  ): Promise<RingMemoriesResponse> {
    return this.memories.activate(request);
  }

  @GrpcMethod(RING_MEMORY_SERVICE_NAME, 'DisableRingMemories')
  disableRingMemories(
    request: RingMemoriesRequest,
  ): Promise<RingMemoriesResponse> {
    return this.memories.disable(request);
  }

  @GrpcMethod(RING_MEMORY_SERVICE_NAME, 'ListRingMemoryStates')
  listRingMemoryStates(
    request: RingMemoriesRequest,
  ): Promise<RingMemoryStatesResponse> {
    return this.memories.states(request);
  }
}
