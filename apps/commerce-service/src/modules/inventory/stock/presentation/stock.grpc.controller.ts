import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  STOCK_SERVICE_NAME,
  type PaginatedGrpcResult,
  type StockAdjustmentRequest,
  type StockLot,
  type StockLotListRequest,
  type StockLotReceiveRequest,
  type StockLotStatusRequest,
  type StockMovement,
  type StockMovementListRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { StockUseCases } from '../application/stock.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class StockGrpcController {
  constructor(private readonly stock: StockUseCases) {}

  @GrpcMethod(STOCK_SERVICE_NAME, 'ListStockLots')
  listStockLots(
    request: StockLotListRequest,
  ): Promise<PaginatedGrpcResult<StockLot>> {
    return this.stock.listLots(request);
  }

  @GrpcMethod(STOCK_SERVICE_NAME, 'ReceiveStockLot')
  receiveStockLot(request: StockLotReceiveRequest): Promise<StockLot> {
    return this.stock.receive(request);
  }

  @GrpcMethod(STOCK_SERVICE_NAME, 'BlockStockLot')
  blockStockLot(request: StockLotStatusRequest): Promise<StockLot> {
    return this.stock.block(request);
  }

  @GrpcMethod(STOCK_SERVICE_NAME, 'UnblockStockLot')
  unblockStockLot(request: StockLotStatusRequest): Promise<StockLot> {
    return this.stock.unblock(request);
  }

  @GrpcMethod(STOCK_SERVICE_NAME, 'ListStockMovements')
  listStockMovements(
    request: StockMovementListRequest,
  ): Promise<PaginatedGrpcResult<StockMovement>> {
    return this.stock.listMovements(request);
  }

  @GrpcMethod(STOCK_SERVICE_NAME, 'AdjustStockLot')
  adjustStockLot(request: StockAdjustmentRequest): Promise<StockLot> {
    return this.stock.adjust(request);
  }
}
