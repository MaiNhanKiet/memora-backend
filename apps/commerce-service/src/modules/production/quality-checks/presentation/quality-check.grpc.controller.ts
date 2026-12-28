import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  WORK_ORDER_STAFF_SERVICE_NAME,
  type QcCheckRequest,
  type WorkOrderDetail,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { RecordCheckUseCase } from '../application/record-check.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class QualityCheckGrpcController {
  constructor(private readonly record: RecordCheckUseCase) {}

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'RecordQcCheck')
  recordQcCheck(request: QcCheckRequest): Promise<WorkOrderDetail> {
    return this.record.execute(request);
  }
}
