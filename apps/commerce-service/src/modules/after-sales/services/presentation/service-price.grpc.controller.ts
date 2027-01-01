import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  SERVICE_PRICE_SERVICE_NAME,
  type CareService,
  type CareServiceCreateRequest,
  type CareServiceListRequest,
  type CareServiceListResponse,
  type CareServiceUpdateRequest,
  type ServicePriceServiceHandler,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { ServicesUseCases } from '../application/services.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class ServicePriceGrpcController implements ServicePriceServiceHandler {
  constructor(private readonly services: ServicesUseCases) {}

  @GrpcMethod(SERVICE_PRICE_SERVICE_NAME, 'ListServices')
  listServices(
    request: CareServiceListRequest,
  ): Promise<CareServiceListResponse> {
    return this.services.list(request);
  }

  @GrpcMethod(SERVICE_PRICE_SERVICE_NAME, 'CreateService')
  createService(request: CareServiceCreateRequest): Promise<CareService> {
    return this.services.create(request);
  }

  @GrpcMethod(SERVICE_PRICE_SERVICE_NAME, 'UpdateService')
  updateService(request: CareServiceUpdateRequest): Promise<CareService> {
    return this.services.update(request);
  }
}
