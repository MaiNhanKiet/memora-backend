import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  STAFF_DELIVERY_SERVICE_NAME,
  type PaginatedGrpcResult,
  type StaffDelivery,
  type StaffDeliveryCancelRequest,
  type StaffDeliveryListRequest,
  type StaffDeliveryRequest,
  type StaffDeliveryReturnRequest,
  type StaffDeliveryServiceHandler,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { StaffDeliveriesUseCases } from '../application/staff-deliveries.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class StaffDeliveryGrpcController implements StaffDeliveryServiceHandler {
  constructor(private readonly deliveries: StaffDeliveriesUseCases) {}

  @GrpcMethod(STAFF_DELIVERY_SERVICE_NAME, 'ListStaffDeliveries')
  listStaffDeliveries(
    request: StaffDeliveryListRequest,
  ): Promise<PaginatedGrpcResult<StaffDelivery>> {
    return this.deliveries.list(request);
  }

  @GrpcMethod(STAFF_DELIVERY_SERVICE_NAME, 'CancelStaffDelivery')
  cancelStaffDelivery(
    request: StaffDeliveryCancelRequest,
  ): Promise<StaffDelivery> {
    return this.deliveries.cancel(request);
  }

  @GrpcMethod(STAFF_DELIVERY_SERVICE_NAME, 'RenewDeliveryCode')
  renewDeliveryCode(request: StaffDeliveryRequest): Promise<StaffDelivery> {
    return this.deliveries.renewCode(request);
  }

  @GrpcMethod(STAFF_DELIVERY_SERVICE_NAME, 'ReturnDelivery')
  returnDelivery(request: StaffDeliveryReturnRequest): Promise<StaffDelivery> {
    return this.deliveries.takeBack(request);
  }
}
