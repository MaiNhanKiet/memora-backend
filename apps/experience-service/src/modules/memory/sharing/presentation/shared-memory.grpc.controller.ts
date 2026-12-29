import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  SHARED_MEMORY_SERVICE_NAME,
  type MemoryUnlockRequest,
  type MemoryUnlockResponse,
  type RingScanRequest,
  type RingScanResponse,
  type ScannedMemoryRequest,
  type ScannedMemoryUnlockRequest,
  type SharedMemory,
  type SharedMemoryRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { RingScan } from '../application/ring-scan';
import { SharedMemories } from '../application/shared-memories';

/** Without an actor: the PIN is what opens a shared memory. */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class SharedMemoryGrpcController {
  constructor(
    private readonly shared: SharedMemories,
    private readonly rings: RingScan,
  ) {}

  @GrpcMethod(SHARED_MEMORY_SERVICE_NAME, 'UnlockMemory')
  unlockMemory(request: MemoryUnlockRequest): Promise<MemoryUnlockResponse> {
    return this.shared.unlock(request);
  }

  @GrpcMethod(SHARED_MEMORY_SERVICE_NAME, 'GetSharedMemory')
  getSharedMemory(request: SharedMemoryRequest): Promise<SharedMemory> {
    return this.shared.get(request);
  }

  @GrpcMethod(SHARED_MEMORY_SERVICE_NAME, 'ScanRing')
  scanRing(request: RingScanRequest): Promise<RingScanResponse> {
    return this.rings.scan(request);
  }

  @GrpcMethod(SHARED_MEMORY_SERVICE_NAME, 'UnlockScannedMemory')
  unlockScannedMemory(
    request: ScannedMemoryUnlockRequest,
  ): Promise<MemoryUnlockResponse> {
    return this.rings.unlock(request);
  }

  @GrpcMethod(SHARED_MEMORY_SERVICE_NAME, 'GetScannedMemory')
  getScannedMemory(request: ScannedMemoryRequest): Promise<SharedMemory> {
    return this.rings.get(request);
  }
}
