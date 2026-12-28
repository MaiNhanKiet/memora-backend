import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ALLOCATION_SERVICE_NAME,
  type AllocationReleaseRequest,
  type AllocationScrapRequest,
  type RingStock,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { AllocationsUseCases } from '../application/allocations.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class AllocationGrpcController {
  constructor(private readonly allocations: AllocationsUseCases) {}

  @GrpcMethod(ALLOCATION_SERVICE_NAME, 'ScrapAllocation')
  scrapAllocation(request: AllocationScrapRequest): Promise<RingStock> {
    return this.allocations.scrap(request);
  }

  @GrpcMethod(ALLOCATION_SERVICE_NAME, 'ReleaseAllocation')
  releaseAllocation(request: AllocationReleaseRequest): Promise<RingStock> {
    return this.allocations.release(request);
  }
}
