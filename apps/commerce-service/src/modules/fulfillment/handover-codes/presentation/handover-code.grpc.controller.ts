import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  HANDOVER_CODE_SERVICE_NAME,
  type HandoverCode,
  type HandoverCodeRequest,
  type HandoverCodeServiceHandler,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { HandoverCodeUseCase } from '../application/handover-code.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class HandoverCodeGrpcController implements HandoverCodeServiceHandler {
  constructor(private readonly codes: HandoverCodeUseCase) {}

  @GrpcMethod(HANDOVER_CODE_SERVICE_NAME, 'GetHandoverCode')
  getHandoverCode(request: HandoverCodeRequest): Promise<HandoverCode> {
    return this.codes.run(request);
  }
}
