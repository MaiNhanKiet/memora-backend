import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  RING_ENGRAVING_SERVICE_NAME,
  type RingEngravingConfirmRequest,
  type RingEngravingRetakeRequest,
  type RingEngravings,
  type RingEngravingSourceRequest,
  type RingEngravingsRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { RingEngravingUseCases } from '../application/ring-engraving.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class RingEngravingGrpcController {
  constructor(private readonly engravings: RingEngravingUseCases) {}

  @GrpcMethod(RING_ENGRAVING_SERVICE_NAME, 'GetRingEngravings')
  getRingEngravings(request: RingEngravingsRequest): Promise<RingEngravings> {
    return this.engravings.get(request);
  }

  @GrpcMethod(RING_ENGRAVING_SERVICE_NAME, 'UseRingEngravingSource')
  useRingEngravingSource(
    request: RingEngravingSourceRequest,
  ): Promise<RingEngravings> {
    return this.engravings.useSource(request);
  }

  @GrpcMethod(RING_ENGRAVING_SERVICE_NAME, 'ConfirmRingEngravings')
  confirmRingEngravings(
    request: RingEngravingConfirmRequest,
  ): Promise<RingEngravings> {
    return this.engravings.confirm(request);
  }

  @GrpcMethod(RING_ENGRAVING_SERVICE_NAME, 'RetakeRingEngraving')
  retakeRingEngraving(
    request: RingEngravingRetakeRequest,
  ): Promise<RingEngravings> {
    return this.engravings.retake(request);
  }
}
