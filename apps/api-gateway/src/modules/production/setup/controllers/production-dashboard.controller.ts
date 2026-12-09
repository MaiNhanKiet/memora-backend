import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ProductionSetupGrpcClient } from '../../clients/production-setup-grpc.client';
import { ApiGetProductionDashboard } from '../docs/production-setup.swagger';

@ApiTags('production-setup')
@Controller('admin/production/dashboard')
export class ProductionDashboardController {
  constructor(private readonly setup: ProductionSetupGrpcClient) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiGetProductionDashboard()
  async get(@CurrentUser() user: AuthenticatedPrincipal) {
    const dashboard = await this.setup.getProductionDashboard({
      actor: toVerifiedActor(user),
    });
    return {
      ...dashboard,
      workOrdersByStatus: dashboard.workOrdersByStatus ?? [],
      jewelerLoad: dashboard.jewelerLoad ?? [],
    };
  }
}
