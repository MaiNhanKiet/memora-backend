import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ProductionSetupGrpcClient } from '../../clients/production-setup-grpc.client';
import { ApiGetProductionPackage } from '../docs/production-setup.swagger';
import { toProductionPackageResponse } from '../mappers/production-package.mapper';

@ApiTags('production-setup')
@Controller('admin/production/packages')
export class ProductionPackagesController {
  constructor(private readonly setup: ProductionSetupGrpcClient) {}

  @Get(':packageId')
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiGetProductionPackage()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('packageId', ParseUUIDPipe) packageId: string,
  ) {
    const detail = await this.setup.getProductionPackage({
      actor: toVerifiedActor(user),
      packageId,
    });
    return toProductionPackageResponse(detail);
  }
}
