import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ServicePricesGrpcClient } from '../../clients/service-prices-grpc.client';
import {
  ApiCreateServiceDocs,
  ApiListManagedServicesDocs,
  ApiUpdateServiceDocs,
} from '../docs/services.swagger';
import {
  CareServiceParamDto,
  CreateCareServiceBodyDto,
  UpdateCareServiceBodyDto,
  type ManagedCareServiceDto,
} from '../dto/services.dto';
import { toManagedCareServiceDto } from '../mappers/services-http.mapper';

@ApiTags('after-sales-services')
@Controller('admin/after-sales/services')
export class ManageServicesController {
  constructor(private readonly services: ServicePricesGrpcClient) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CLAIM_INTAKE)
  @Header('Cache-Control', 'private, no-store')
  @ApiListManagedServicesDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<ManagedCareServiceDto[]> {
    const { items = [] } = await this.services.list({
      actor: toVerifiedActor(user),
      all: true,
    });
    return items.map(toManagedCareServiceDto);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.CLAIM_MANAGE)
  @ApiCreateServiceDocs()
  async create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateCareServiceBodyDto,
  ): Promise<ManagedCareServiceDto> {
    return toManagedCareServiceDto(
      await this.services.create({
        actor: toVerifiedActor(user),
        code: body.code,
        name: body.name,
        serviceType: body.serviceType,
        priceVnd: body.priceVnd == null ? undefined : String(body.priceVnd),
        durationDays: body.durationDays,
        priceNote: body.priceNote ?? undefined,
      }),
    );
  }

  @Patch(':serviceId')
  @RequirePermissions(PERMISSIONS.CLAIM_MANAGE)
  @ApiUpdateServiceDocs()
  async update(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { serviceId }: CareServiceParamDto,
    @Body() body: UpdateCareServiceBodyDto,
  ): Promise<ManagedCareServiceDto> {
    return toManagedCareServiceDto(
      await this.services.update({
        actor: toVerifiedActor(user),
        serviceId,
        name: body.name,
        priceVnd:
          body.priceVnd === undefined ? undefined : String(body.priceVnd),
        durationDays: body.durationDays,
        priceNote: body.priceNote === null ? '' : body.priceNote,
        active: body.active,
      }),
    );
  }
}
