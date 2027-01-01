import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ALLOCATION_SERVICE_NAME,
  INVENTORY_PACKAGE,
  WORKSHOP_BLANK_SERVICE_NAME,
  type AllocationReleaseRequest,
  type AllocationScrapRequest,
  type AllocationServiceClient,
  type PaginatedGrpcResult,
  type RingStock,
  type WorkshopBlank,
  type WorkshopBlankCancelRequest,
  type WorkshopBlankChangeRequest,
  type WorkshopBlankCheckRequest,
  type WorkshopBlankListRequest,
  type WorkshopBlankOrderRequest,
  type WorkshopBlankServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const WORKSHOP_BLANKS_GRPC_CLIENT = 'WORKSHOP_BLANKS_GRPC_CLIENT';

export function workshopBlanksGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: WORKSHOP_BLANKS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: INVENTORY_PACKAGE,
    protoFile: 'inventory/v1/workshop-blank.proto',
    optional: true,
  });
}

/** Blanks from a workshop, and the parts that are held for a ring. */
@Injectable()
export class WorkshopBlanksGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private blanks!: WorkshopBlankServiceClient;
  private allocations!: AllocationServiceClient;

  constructor(
    @Inject(WORKSHOP_BLANKS_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.blanks = this.grpcClient.getService(WORKSHOP_BLANK_SERVICE_NAME);
    this.allocations = this.grpcClient.getService(ALLOCATION_SERVICE_NAME);
  }

  listWorkshopBlanks(
    request: WorkshopBlankListRequest,
  ): Promise<PaginatedGrpcResult<WorkshopBlank>> {
    return this.unary((metadata) =>
      this.blanks.listWorkshopBlanks(request, metadata),
    );
  }

  orderWorkshopBlank(
    request: WorkshopBlankOrderRequest,
  ): Promise<WorkshopBlank> {
    return this.unary((metadata) =>
      this.blanks.orderWorkshopBlank(request, metadata),
    );
  }

  changeWorkshopBlank(
    request: WorkshopBlankChangeRequest,
  ): Promise<WorkshopBlank> {
    return this.unary((metadata) =>
      this.blanks.changeWorkshopBlank(request, metadata),
    );
  }

  checkWorkshopBlank(
    request: WorkshopBlankCheckRequest,
  ): Promise<WorkshopBlank> {
    return this.unary((metadata) =>
      this.blanks.checkWorkshopBlank(request, metadata),
    );
  }

  cancelWorkshopBlank(
    request: WorkshopBlankCancelRequest,
  ): Promise<WorkshopBlank> {
    return this.unary((metadata) =>
      this.blanks.cancelWorkshopBlank(request, metadata),
    );
  }

  scrapAllocation(request: AllocationScrapRequest): Promise<RingStock> {
    return this.unary((metadata) =>
      this.allocations.scrapAllocation(request, metadata),
    );
  }

  releaseAllocation(request: AllocationReleaseRequest): Promise<RingStock> {
    return this.unary((metadata) =>
      this.allocations.releaseAllocation(request, metadata),
    );
  }
}
