import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  MEMORY_SERVICE_NAME,
  type GetMemoryByArScanRequest,
  type GetMemoryBySessionResponse,
  type MemoryServiceHandler,
  type MemoryUnlockResponse,
  type ScanMemoryArRequest,
  type ScanMemoryArResponse,
  type UnlockMemoryByArScanRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import {
  ArScanCardAccessUseCase,
  ScanMemoryArUseCase,
} from '../application/ar-scan.use-cases';

/** Thin gRPC adapter for the public AR scan (Gateway is the only caller). */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class MemoryArScanGrpcController implements Pick<
  MemoryServiceHandler,
  'scanMemoryAr' | 'unlockMemoryByArScan' | 'getMemoryByArScan'
> {
  constructor(
    private readonly scanUseCase: ScanMemoryArUseCase,
    private readonly accessUseCase: ArScanCardAccessUseCase,
  ) {}

  @GrpcMethod(MEMORY_SERVICE_NAME, 'ScanMemoryAr')
  scanMemoryAr(request: ScanMemoryArRequest): Promise<ScanMemoryArResponse> {
    return this.scanUseCase.execute(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'UnlockMemoryByArScan')
  unlockMemoryByArScan(
    request: UnlockMemoryByArScanRequest,
  ): Promise<MemoryUnlockResponse> {
    return this.accessUseCase.unlockContents(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'GetMemoryByArScan')
  getMemoryByArScan(
    request: GetMemoryByArScanRequest,
  ): Promise<GetMemoryBySessionResponse> {
    return this.accessUseCase.getContents(request);
  }
}
