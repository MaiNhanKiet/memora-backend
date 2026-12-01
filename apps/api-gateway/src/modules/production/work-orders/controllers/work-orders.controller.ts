import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Roles,
  RequirePermissions,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { WorkOrdersGrpcClient } from '../clients/work-orders-grpc.client';
import {
  ApiCreateWorkOrder,
  ApiAssignWorkOrder,
  ApiListWorkOrder,
  ApiDetailsWorkOrder,
  ApiStartWorkOrder,
  ApiStepWorkOrder,
  ApiCompleteWorkOrder,
} from '../docs/work-orders.swagger';
import {
  AssignWorkOrderDto,
  CreateWorkOrderDto,
  AssignedWorkOrdersQueryDto,
  CompleteProductionStepDto,
} from '../dto/work-orders.dto';

@ApiTags('production-work-orders')
@Controller()
export class WorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersGrpcClient) {}

  @Post('admin/production/work-orders')
  @Roles('MANAGER')
  @RequirePermissions(
    PERMISSIONS.PRODUCTION_PLAN,
    PERMISSIONS.INVENTORY_ALLOCATE,
  )
  @ApiCreateWorkOrder()
  create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateWorkOrderDto,
  ) {
    return this.workOrders.createWorkOrder({
      actor: toVerifiedActor(user),
      orderId: body.orderId.toLowerCase(),
      ringItemId: body.ringItemId.toLowerCase(),
      routeId: body.routeId.toLowerCase(),
    });
  }

  @Post('admin/production/work-orders/:workOrderId/assignments')
  @HttpCode(HttpStatus.OK)
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @ApiAssignWorkOrder()
  assign(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
    @Body() body: AssignWorkOrderDto,
  ) {
    return this.workOrders.assignWorkOrder({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
      jewelerUserId: body.jewelerUserId.toLowerCase(),
      reason: body.reason,
    });
  }

  @Get('production/work-orders/assigned')
  @Roles('JEWELER')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiListWorkOrder()
  list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: AssignedWorkOrdersQueryDto,
  ) {
    return this.workOrders.listAssignedWorkOrders({
      actor: toVerifiedActor(user),
      status: query.status,
      page: query.page,
      limit: query.limit,
    });
  }

  @Get('production/work-orders/:workOrderId')
  @Roles('JEWELER')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiDetailsWorkOrder()
  details(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
  ) {
    return this.workOrders.getAssignedWorkOrder({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
    });
  }

  @Post('production/work-orders/:workOrderId/start')
  @HttpCode(HttpStatus.OK)
  @Roles('JEWELER')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiStartWorkOrder()
  start(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
  ) {
    return this.workOrders.startWorkOrder({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
    });
  }

  @Post('production/work-orders/:workOrderId/steps/:stepId/complete')
  @HttpCode(HttpStatus.OK)
  @Roles('JEWELER')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiStepWorkOrder()
  step(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
    @Param('stepId', ParseUUIDPipe) stepId: string,
    @Body() body: CompleteProductionStepDto,
  ) {
    return this.workOrders.completeWorkOrderStep({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
      stepId: stepId.toLowerCase(),
      result: body.result,
      note: body.note,
    });
  }

  @Post('production/work-orders/:workOrderId/complete')
  @HttpCode(HttpStatus.OK)
  @Roles('JEWELER')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiCompleteWorkOrder()
  complete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
  ) {
    return this.workOrders.completeWorkOrder({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
    });
  }
}
