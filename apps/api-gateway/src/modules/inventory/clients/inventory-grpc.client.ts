import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  INVENTORY_PACKAGE,
  STOCK_SERVICE_NAME,
  type PaginatedGrpcResult,
  type StockAdjustmentRequest,
  type StockLot,
  type StockLotListRequest,
  type StockLotReceiveRequest,
  type StockLotStatusRequest,
  type StockMovement,
  type StockMovementListRequest,
  type StockServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const COMMERCE_INVENTORY_GRPC_CLIENT = 'COMMERCE_INVENTORY_GRPC_CLIENT';

export function commerceInventoryGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: COMMERCE_INVENTORY_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: INVENTORY_PACKAGE,
    protoFile: 'inventory/v1/inventory.proto',
    optional: true,
  });
}

@Injectable()
export class InventoryGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: StockServiceClient;

  constructor(
    @Inject(COMMERCE_INVENTORY_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service =
      this.grpcClient.getService<StockServiceClient>(STOCK_SERVICE_NAME);
  }

  listStockLots(
    request: StockLotListRequest,
  ): Promise<PaginatedGrpcResult<StockLot>> {
    return this.unary((metadata) =>
      this.service.listStockLots(request, metadata),
    );
  }

  receiveStockLot(request: StockLotReceiveRequest): Promise<StockLot> {
    return this.unary((metadata) =>
      this.service.receiveStockLot(request, metadata),
    );
  }

  blockStockLot(request: StockLotStatusRequest): Promise<StockLot> {
    return this.unary((metadata) =>
      this.service.blockStockLot(request, metadata),
    );
  }

  unblockStockLot(request: StockLotStatusRequest): Promise<StockLot> {
    return this.unary((metadata) =>
      this.service.unblockStockLot(request, metadata),
    );
  }

  listStockMovements(
    request: StockMovementListRequest,
  ): Promise<PaginatedGrpcResult<StockMovement>> {
    return this.unary((metadata) =>
      this.service.listStockMovements(request, metadata),
    );
  }

  adjustStockLot(request: StockAdjustmentRequest): Promise<StockLot> {
    return this.unary((metadata) =>
      this.service.adjustStockLot(request, metadata),
    );
  }
}
