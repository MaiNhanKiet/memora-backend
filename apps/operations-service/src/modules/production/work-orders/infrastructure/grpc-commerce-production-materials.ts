import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientGrpcProxy } from '@nestjs/microservices';
import { status, type Metadata, type ServiceError } from '@grpc/grpc-js';
import { join } from 'node:path';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { INTERNAL_GRPC_AUTH_METADATA_KEY } from '@app/common';
import { createOutgoingGrpcMetadata } from '@app/logger';
import type {
  AllocateProductionMaterialsRequest,
  ConsumeProductionMaterialsRequest,
  InventoryServiceClient,
  WriteOffProductionMaterialsRequest,
} from '@app/contracts';

@Injectable()
export class GrpcCommerceProductionMaterials implements OnModuleDestroy {
  private readonly proxy: ClientGrpcProxy;
  private readonly secret: string;

  constructor(config: ConfigService) {
    const root = join(process.cwd(), 'proto');
    this.secret = config.getOrThrow<string>(
      'operations.commerceInternalGrpcSecret',
    );
    this.proxy = new ClientGrpcProxy({
      url: config.getOrThrow<string>('operations.commerceGrpcUrl'),
      package: 'memora.commerce.v1',
      protoPath: join(root, 'commerce/v1/inventory.proto'),
      loader: { includeDirs: [root], keepCase: false },
    });
  }

  onModuleDestroy() {
    this.proxy.close();
  }

  allocate(request: AllocateProductionMaterialsRequest) {
    return this.call((service, metadata) =>
      service.allocateProductionMaterials(request, metadata),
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
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.secret);
    try {
      return await firstValueFrom(
        request(
          this.proxy.getService<InventoryServiceClient>('InventoryService'),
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
