import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { WorkOrdersGrpcClient } from '../../clients/work-orders-grpc.client';
import {
  ApiCompleteWorkDocs,
  ApiGetOwnWorkOrderDocs,
  ApiListOwnWorkOrdersDocs,
  ApiReportWorkIssueDocs,
  ApiStartWorkDocs,
} from '../docs/work-orders.swagger';
import {
  ListOwnWorkOrdersQueryDto,
  ReportWorkIssueBodyDto,
  WorkOrderParamDto,
} from '../dto/work-orders.request.dto';
import type {
  WorkOrderDto,
  WorkOrderSummaryDto,
} from '../dto/work-orders.response.dto';
import {
  toWorkOrderDto,
  toWorkOrderSummaryDto,
} from '../mappers/work-orders-http.mapper';

/** The own work of a Jeweler. That of another one is not found. */
@ApiTags('production')
@Controller('production/work-orders')
@RequirePermissions(PERMISSIONS.PRODUCTION_EXECUTE)
export class JewelerWorkController {
  constructor(private readonly work: WorkOrdersGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListOwnWorkOrdersDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListOwnWorkOrdersQueryDto,
  ): Promise<SuccessResponse<WorkOrderSummaryDto[]>> {
    const { data = [], pagination } = await this.work.listOwnWorkOrders({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      status: query.status,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toWorkOrderSummaryDto),
      pagination,
    });
  }

  @Get(':workOrderId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOwnWorkOrderDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
  ): Promise<WorkOrderDto> {
    return toWorkOrderDto(
      await this.work.getOwnWorkOrder({
        actor: toVerifiedActor(user),
        workOrderId,
      }),
    );
  }

  @Post(':workOrderId/start')
  @HttpCode(HttpStatus.OK)
  @ApiStartWorkDocs()
  async start(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
  ): Promise<WorkOrderDto> {
    return toWorkOrderDto(
      await this.work.startWork({ actor: toVerifiedActor(user), workOrderId }),
    );
  }

  @Post(':workOrderId/issue')
  @HttpCode(HttpStatus.OK)
  @ApiReportWorkIssueDocs()
  async reportIssue(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
    @Body() { note }: ReportWorkIssueBodyDto,
  ): Promise<WorkOrderDto> {
    return toWorkOrderDto(
      await this.work.reportWorkIssue({
        actor: toVerifiedActor(user),
        workOrderId,
        note,
      }),
    );
  }

  @Post(':workOrderId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiCompleteWorkDocs()
  async complete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workOrderId }: WorkOrderParamDto,
  ): Promise<WorkOrderDto> {
    return toWorkOrderDto(
      await this.work.completeWork({
        actor: toVerifiedActor(user),
        workOrderId,
      }),
    );
  }
}
