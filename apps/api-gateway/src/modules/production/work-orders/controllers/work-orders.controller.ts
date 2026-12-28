import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ProductionSetupGrpcClient } from '../../clients/production-setup-grpc.client';
import { WorkOrdersGrpcClient } from '../../clients/work-orders-grpc.client';
import { resolvePlanningRoutesMode } from '../mappers/planning-routes-mode.mapper';
import {
  ApiCreateWorkOrder,
  ApiPreviewWorkOrder,
  ApiWorkOrderPlanningOptions,
  ApiAuthorizeLaserExecution,
  ApiRecordLaserExecution,
  ApiAssignWorkOrder,
  ApiListWorkOrder,
  ApiDetailsWorkOrder,
  ApiStartWorkOrder,
  ApiStepWorkOrder,
  ApiCompleteWorkOrder,
  ApiListManagedWorkOrders,
  ApiReportProductionIncident,
  ApiWorkOrderMaterials,
  ApiWorkOrderHistory,
  ApiWorkOrderHistoryDetail,
} from '../docs/work-orders.swagger';
import {
  AssignWorkOrderDto,
  WorkOrderPlanningOptionsQueryDto,
  AuthorizeLaserExecutionDto,
  RecordLaserExecutionDto,
  CreateWorkOrderDto,
  PreviewWorkOrderDto,
  AssignedWorkOrdersQueryDto,
  CompleteProductionStepDto,
  ManagedWorkOrdersQueryDto,
  ReportProductionIncidentDto,
  WorkOrderHistoryQueryDto,
} from '../dto/work-orders.dto';
import { WorkOrderAccessService } from '../services/work-order-access.service';

@ApiTags('production-work-orders')
@Controller()
export class WorkOrdersController {
  constructor(
    private readonly workOrders: WorkOrdersGrpcClient,
    private readonly setup: ProductionSetupGrpcClient,
    private readonly access: WorkOrderAccessService,
  ) {}

  @Get('admin/production/routes')
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiWorkOrderPlanningOptions()
  planningOptions(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: WorkOrderPlanningOptionsQueryDto,
  ) {
    const mode = resolvePlanningRoutesMode(query);
    if (mode.kind === 'TEMPLATE') {
      return this.setup.listProductionRouteVersions({
        actor: toVerifiedActor(user),
        ringTemplateId: mode.templateId,
        routeCode: mode.routeCode,
      });
    }
    return this.workOrders.listWorkOrderPlanningOptions({
      actor: toVerifiedActor(user),
      orderId: mode.orderId,
      ringItemId: mode.ringItemId,
    });
  }

  @Post('production/work-orders/:workOrderId/laser/authorize')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @RequirePermissions(PERMISSIONS.LASER_OPERATE)
  @ApiAuthorizeLaserExecution()
  authorizeLaser(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
    @Body() body: AuthorizeLaserExecutionDto,
  ) {
    return this.workOrders.authorizeLaserExecution({
      actor: toVerifiedActor(user),
      workOrderId,
      stepId: body.stepId,
    });
  }

  @Post('production/work-orders/:workOrderId/laser/executions')
  @RequirePermissions(PERMISSIONS.LASER_OPERATE)
  @ApiRecordLaserExecution()
  recordLaser(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
    @Body() body: RecordLaserExecutionDto,
  ) {
    return this.workOrders.recordLaserExecution({
      ...body,
      actor: toVerifiedActor(user),
      workOrderId,
    });
  }

  @Get('admin/production/work-orders')
  @RequirePermissions(PERMISSIONS.PRODUCTION_PLAN)
  @ApiListManagedWorkOrders()
  async listManaged(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ManagedWorkOrdersQueryDto,
  ) {
    const result = await this.workOrders.listManagedWorkOrders({
      actor: toVerifiedActor(user),
      status: query.status,
      jewelerId: query.jewelerId?.toLowerCase(),
      orderId: query.orderId?.toLowerCase(),
      ringItemId: query.ringItemId?.toLowerCase(),
      productionAttemptId: query.productionAttemptId?.toLowerCase(),
      hasOpenIncident:
        query.hasOpenIncident === undefined
          ? undefined
          : query.hasOpenIncident === 'true',
      page: query.page,
      limit: query.limit,
    });
    return toPaginatedSuccessResponse({
      data: result.items,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total ?? 0,
      },
    });
  }

  @Post('admin/production/work-orders/preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(
    PERMISSIONS.PRODUCTION_PLAN,
    PERMISSIONS.INVENTORY_ALLOCATE,
  )
  @ApiPreviewWorkOrder()
  preview(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: PreviewWorkOrderDto,
  ) {
    return this.workOrders.previewWorkOrder({
      actor: toVerifiedActor(user),
      orderId: body.orderId.toLowerCase(),
      ringItemId: body.ringItemId.toLowerCase(),
      routeId: body.routeId.toLowerCase(),
    });
  }

  @Post('admin/production/work-orders')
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
      claimId: body.claimId?.toLowerCase(),
      routeId: body.routeId.toLowerCase(),
      requestId: body.requestId?.toLowerCase(),
      expectedRouteVersion: body.expectedRouteVersion,
      expectedPlanFingerprint: body.expectedPlanFingerprint,
    });
  }

  @Post('admin/production/work-orders/:workOrderId/assignments')
  @HttpCode(HttpStatus.OK)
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
      ...(body.expectedAssignment === null
        ? { expectUnassigned: true }
        : { expectedAssignmentId: body.expectedAssignment.toLowerCase() }),
      reason: body.reason,
    });
  }

  @Get('production/work-orders/assigned')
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

  // Declared before ':workOrderId' so the literal segment is not read as an id.
  @Get('production/work-orders/history')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiWorkOrderHistory()
  history(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: WorkOrderHistoryQueryDto,
  ) {
    return this.workOrders.listWorkOrderHistory({
      actor: toVerifiedActor(user),
      page: query.page,
      limit: query.limit,
    });
  }

  @Get('production/work-orders/:workOrderId/history-detail')
  // J-BE-08: QC rounds carry presigned photo URLs.
  @Header('Cache-Control', 'private, no-store')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiWorkOrderHistoryDetail()
  historyDetail(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
  ) {
    return this.workOrders.getWorkOrderHistory({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
    });
  }

  @Get('production/work-orders/:workOrderId/materials')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiWorkOrderMaterials()
  materials(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
  ) {
    return this.workOrders.getAssignedWorkOrderMaterials({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
    });
  }

  @Get('production/work-orders/:workOrderId')
  @Header('Cache-Control', 'private, no-store')
  @ApiDetailsWorkOrder()
  async details(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
  ) {
    const access = await this.access.detailAccess(user);
    const request = {
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
    };
    return access === 'manager'
      ? this.workOrders.getManagedWorkOrder(request)
      : this.workOrders.getAssignedWorkOrder(request);
  }

  @Post('production/work-orders/:workOrderId/exceptions')
  @RequirePermissions(PERMISSIONS.PRODUCTION_STEP_EXECUTE)
  @ApiReportProductionIncident()
  reportIncident(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('workOrderId', ParseUUIDPipe) workOrderId: string,
    @Body() body: ReportProductionIncidentDto,
  ) {
    return this.workOrders.reportProductionException({
      actor: toVerifiedActor(user),
      workOrderId: workOrderId.toLowerCase(),
      stepId: body.stepId,
      requestId: body.requestId,
      exceptionType: body.exceptionType,
      evidence: body.evidence,
    });
  }

  @Post('production/work-orders/:workOrderId/start')
  @HttpCode(HttpStatus.OK)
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
