import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_SERVICE_NAME,
  ORDER_STAFF_SERVICE_NAME,
  type OrderActionCounts,
  type OrderDetail,
  type OrderEngravingDropRequest,
  type OrderEventListResponse,
  type OrderFulfillmentRequest,
  type OrderListItem,
  type OrderListRequest,
  type OrderRequest,
  type OrderRing,
  type OrderRingRequest,
  type OrderStaffListRequest,
  type OrderStaffRequest,
  type OrderStageCounts,
  type OrderTimeline,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { BuyerOrdersUseCases } from '../application/buyer-orders.use-cases';
import { ChangeFulfillmentUseCase } from '../application/change-fulfillment.use-case';
import { DropEngravingUseCase } from '../application/drop-engraving.use-case';
import { EnableRingMemoryUseCase } from '../application/enable-ring-memory.use-case';
import { StaffOrdersUseCases } from '../application/staff-orders.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class OrderGrpcController {
  constructor(
    private readonly buyer: BuyerOrdersUseCases,
    private readonly staff: StaffOrdersUseCases,
    private readonly engravings: DropEngravingUseCase,
    private readonly fulfillment: ChangeFulfillmentUseCase,
    private readonly memories: EnableRingMemoryUseCase,
  ) {}

  @GrpcMethod(ORDER_SERVICE_NAME, 'ListOrders')
  listOrders(
    request: OrderListRequest,
  ): Promise<PaginatedGrpcResult<OrderListItem>> {
    return this.buyer.list(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'GetOrder')
  getOrder(request: OrderRequest): Promise<OrderDetail> {
    return this.buyer.get(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'GetOrderTimeline')
  getOrderTimeline(request: OrderRequest): Promise<OrderTimeline> {
    return this.buyer.timeline(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'GetOrderRing')
  getOrderRing(request: OrderRingRequest): Promise<OrderRing> {
    return this.buyer.ring(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'ChangeFulfillment')
  changeFulfillment(request: OrderFulfillmentRequest): Promise<OrderDetail> {
    return this.fulfillment.run(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'EnableRingMemory')
  enableRingMemory(request: OrderRingRequest): Promise<OrderRing> {
    return this.memories.run(request);
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'ListStaffOrders')
  listStaffOrders(
    request: OrderStaffListRequest,
  ): Promise<PaginatedGrpcResult<OrderListItem>> {
    return this.staff.list(request);
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'GetOrderStageCounts')
  getOrderStageCounts(): Promise<OrderStageCounts> {
    return this.staff.stageCounts();
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'GetOrderActionCounts')
  getOrderActionCounts(): Promise<OrderActionCounts> {
    return this.staff.actionCounts();
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'GetStaffOrder')
  getStaffOrder(request: OrderStaffRequest): Promise<OrderDetail> {
    return this.staff.get(request);
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'ListOrderEvents')
  listOrderEvents(request: OrderStaffRequest): Promise<OrderEventListResponse> {
    return this.staff.events(request);
  }

  @GrpcMethod(ORDER_STAFF_SERVICE_NAME, 'DropOrderEngraving')
  dropOrderEngraving(request: OrderEngravingDropRequest): Promise<OrderDetail> {
    return this.engravings.drop(request);
  }
}
