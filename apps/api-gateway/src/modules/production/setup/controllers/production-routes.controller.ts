import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ProductionSetupGrpcClient } from '../../clients/production-setup-grpc.client';
import { ApiCreateProductionRoute } from '../docs/production-setup.swagger';
import { CreateProductionRouteDto } from '../dto/production-setup.dto';

@ApiTags('production-setup')
@Controller('admin/production/routes')
export class ProductionRoutesController {
  constructor(private readonly setup: ProductionSetupGrpcClient) {}

  // GET admin/production/routes (planning options and ACTIVE route versions) lives in WorkOrdersController.
  @Post()
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiCreateProductionRoute()
  create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateProductionRouteDto,
  ) {
    return this.setup.createProductionRouteVersion({
      actor: toVerifiedActor(user),
      ringTemplateId: body.ringTemplateId,
      routeCode: body.routeCode,
      name: body.name,
      expectedActiveRouteId: body.expectedActiveRouteId ?? undefined,
      steps: body.steps.map((step) => ({
        code: step.code,
        name: step.name,
        sequenceNo: step.sequenceNo,
        instructions: step.instructions,
        requiredSkills: step.requiredSkills ?? [],
        laserProfiles: step.laserProfiles ?? [],
      })),
    });
  }
}
