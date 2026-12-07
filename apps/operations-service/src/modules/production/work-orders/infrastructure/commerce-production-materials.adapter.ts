import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status, type Metadata, type ServiceError } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import type {
  AllocateProductionMaterialsRequest,
  ConsumeProductionMaterialsRequest,
  InventoryServiceClient,
  PreviewProductionMaterialsRequest,
  WriteOffProductionMaterialsRequest,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';

@Injectable()
export class GrpcCommerceProductionMaterials {
  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  allocate(request: AllocateProductionMaterialsRequest) {
    return this.call((service, metadata) =>
      service.allocateProductionMaterials(request, metadata),
    );
  }

  preview(request: PreviewProductionMaterialsRequest) {
    return this.call((service, metadata) =>
      service.previewProductionMaterials(request, metadata),
    );
  }

  consume(request: ConsumeProductionMaterialsRequest) {
    return this.call((service, metadata) =>
      service.consumeProductionMaterials(request, metadata),
    );
  }

  writeOff(request: WriteOffProductionMaterialsRequest) {
    return this.call((service, metadata) =>
      service.writeOffProductionMaterials(request, metadata),
    );
  }

  private async call<T>(
    request: (
      service: InventoryServiceClient,
      metadata: Metadata,
    ) => Observable<T>,
  ): Promise<T> {
    const metadata = this.commerce.metadata();
    try {
      return await firstValueFrom(
        request(
          this.commerce.service<InventoryServiceClient>('InventoryService'),
          metadata,
        ).pipe(timeout(2000)),
      );
    } catch (cause: unknown) {
      const code = (cause as Partial<ServiceError> | undefined)?.code;
      if (
        code === status.ALREADY_EXISTS ||
        code === status.FAILED_PRECONDITION
      ) {
        throw new ConflictException(
          'Production materials are unavailable or no longer eligible',
          { cause },
        );
      }
      throw new ServiceUnavailableException(
        'Commerce material verification is unavailable',
        { cause },
      );
    }
  }
}
