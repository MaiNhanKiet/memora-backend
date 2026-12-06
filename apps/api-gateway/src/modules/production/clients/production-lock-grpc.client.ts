import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  PRODUCTION_LOCK_SERVICE_NAME,
  type GetProductionLockRequest,
  type ProductionLockServiceClient,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';
import { PRODUCTION_GRPC_CLIENT } from './final-qc-grpc.client';

@Injectable()
export class ProductionLockGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: ProductionLockServiceClient;
  constructor(
    config: ConfigService,
    @Inject(PRODUCTION_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }
  onModuleInit() {
    this.service = this.client.getService<ProductionLockServiceClient>(
      PRODUCTION_LOCK_SERVICE_NAME,
    );
  }
  get(request: GetProductionLockRequest) {
    return this.unary((metadata) =>
      this.service.getProductionLock(request, metadata),
    );
  }
}
