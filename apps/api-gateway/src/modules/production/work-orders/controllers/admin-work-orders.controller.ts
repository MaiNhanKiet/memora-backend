import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  RequireAnyPermissions,
  RequirePermissions,
  type AuthenticatedPrincipal,
} from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { WorkOrdersGrpcClient } from '../../clients/work-orders-grpc.client';
import {
  ApiAssignWorkOrderDocs,
  ApiChangeWorkOrderDocs,
  ApiGetWorkOrderDocs,
  ApiListJewelersDocs,
  ApiListRingsToMakeDocs,
  ApiListWorkOrdersDocs,
  ApiProductionDashboardDocs,
  ApiRecordQcCheckDocs,
  ApiResolveWorkOrderIssueDocs,
} from '../docs/work-orders.swagger';
import {
  AssignWorkOrderBodyDto,
  ChangeWorkOrderBodyDto,
  ListRingsToMakeQueryDto,
  ListWorkOrdersQueryDto,
  RecordQcCheckBodyDto,
  ResolveWorkOrderIssueBodyDto,
  WorkOrderParamDto,
} from '../dto/work-orders.request.dto';
import type {
  AdminWorkOrderDto,
  AdminWorkOrderSummaryDto,
  JewelerLoadDto,
  ProductionCountsDto,
  RingToMakeDto,
} from '../dto/work-orders.response.dto';
import {
  toAdminWorkOrderDto,
  toAdminWorkOrderSummaryDto,
  toJewelerLoadDto,
  toProductionCountsDto,
  toRingToMakeDto,
} from '../mappers/work-orders-http.mapper';

@ApiTags('production-admin')
@Controller('admin/production')
export class AdminWorkOrdersController {
  constructor(private readonly work: WorkOrdersGrpcClient) {}

  @Get('rings')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @Header('Cache-Control', 'private, no-store')
  @ApiListRingsToMakeDocs()
  async listRings(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListRingsToMakeQueryDto,
  ): Promise<SuccessResponse<RingToMakeDto[]>> {
    const { data = [], pagination } = await this.work.listRingsToMake({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
    });
    return toPaginatedSuccessResponse({
      data: data.map(toRingToMakeDto),
      pagination,
    });
  }

  @Get('jewelers')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @Header('Cache-Control', 'private, no-store')
  @ApiListJewelersDocs()
  async listJewelers(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<JewelerLoadDto[]> {
    const { items = [] } = await this.work.listJewelers({
      actor: toVerifiedActor(user),
    });
    return items.map(toJewelerLoadDto);
  }

  @Get('dashboard')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @Header('Cache-Control', 'private, no-store')
  @ApiProductionDashboardDocs()
  async dashboard(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<ProductionCountsDto> {
    return toProductionCountsDto(
      await this.work.getProductionCounts({ actor: toVerifiedActor(user) }),
    );
  }

  @Get('work-orders')
  @RequireAnyPermissions(
    PERMISSIONS.PRODUCTION_ASSIGN,
    PERMISSIONS.PRODUCTION_QC,
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiListWorkOrdersDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListWorkOrdersQueryDto,
  ): Promise<SuccessResponse<AdminWorkOrderSummaryDto[]>> {
    const { data = [], pagination } = await this.work.listWorkOrders({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      status: query.status,
      jewelerUserId: query.jewelerUserId,
      overdue: query.overdue,
      search: query.search,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toAdminWorkOrderSummaryDto),
      pagination,
    });
  }

  @Post('work-orders')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @ApiAssignWorkOrderDocs()
  async assign(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: AssignWorkOrderBodyDto,
  ): Promise<AdminWorkOrderDto> {
    return toAdminWorkOrderDto(
      await this.work.assignWorkOrder({
        actor: toVerifiedActor(user),
        ringItemId: body.ringItemId,
        jewelerUserId: body.jewelerUserId,
        dueDate: body.dueDate,
        instructions: body.instructions,
        delayReason: body.delayReason,
      }),
    );
  }

  @Get('work-orders/:workOrderId')
  @RequireAnyPermissions(
    PERMISSIONS.PRODUCTION_ASSIGN,
    PERMISSIONS.PRODUCTION_QC,
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiGetWorkOrderDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
  ): Promise<AdminWorkOrderDto> {
    return toAdminWorkOrderDto(
      await this.work.getWorkOrder({
        actor: toVerifiedActor(user),
        workOrderId,
      }),
    );
  }

  @Patch('work-orders/:workOrderId')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @ApiChangeWorkOrderDocs()
  async change(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
    @Body() body: ChangeWorkOrderBodyDto,
  ): Promise<AdminWorkOrderDto> {
    return toAdminWorkOrderDto(
      await this.work.changeWorkOrder({
        actor: toVerifiedActor(user),
        workOrderId,
        jewelerUserId: body.jewelerUserId,
        dueDate: body.dueDate,
        instructions: body.instructions,
        delayReason: body.delayReason,
      }),
    );
  }

  @Post('work-orders/:workOrderId/issue/resolve')
  @RequirePermissions(PERMISSIONS.PRODUCTION_ASSIGN)
  @HttpCode(HttpStatus.OK)
  @ApiResolveWorkOrderIssueDocs()
  async resolveIssue(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
    @Body() { note }: ResolveWorkOrderIssueBodyDto,
  ): Promise<AdminWorkOrderDto> {
    return toAdminWorkOrderDto(
      await this.work.resolveWorkOrderIssue({
        actor: toVerifiedActor(user),
        workOrderId,
        note,
      }),
    );
  }

  @Post('work-orders/:workOrderId/qc-checks')
  @RequirePermissions(PERMISSIONS.PRODUCTION_QC)
  @HttpCode(HttpStatus.OK)
  @ApiRecordQcCheckDocs()
  async check(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
    @Body() { result, checklist, note }: RecordQcCheckBodyDto,
  ): Promise<AdminWorkOrderDto> {
    return toAdminWorkOrderDto(
      await this.work.recordQcCheck({
        actor: toVerifiedActor(user),
        workOrderId,
        result,
        checklist: {
          size: checklist.size,
          material: checklist.material,
          surface: checklist.surface,
          stones: checklist.stones,
          engraving: checklist.engraving,
        },
        note,
      }),
    );
  }
}
