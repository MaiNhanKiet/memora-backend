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
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { WorkshopBlanksGrpcClient } from '../../clients/workshop-blanks-grpc.client';
import {
  ApiCancelWorkshopBlankDocs,
  ApiChangeWorkshopBlankDocs,
  ApiCheckWorkshopBlankDocs,
  ApiListWorkshopBlanksDocs,
  ApiOrderWorkshopBlankDocs,
} from '../docs/workshop-blanks.swagger';
import {
  CancelWorkshopBlankBodyDto,
  ChangeWorkshopBlankBodyDto,
  CheckWorkshopBlankBodyDto,
  ListWorkshopBlanksQueryDto,
  OrderWorkshopBlankBodyDto,
  WorkshopBlankParamDto,
  type WorkshopBlankDto,
} from '../dto/workshop-blanks.dto';
import { toWorkshopBlankDto } from '../mappers/workshop-blanks-http.mapper';

@ApiTags('commerce-admin-inventory')
@Controller('admin/inventory/custom-blank-orders')
@RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
export class AdminWorkshopBlanksController {
  constructor(private readonly blanks: WorkshopBlanksGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListWorkshopBlanksDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListWorkshopBlanksQueryDto,
  ): Promise<SuccessResponse<WorkshopBlankDto[]>> {
    const { data = [], pagination } = await this.blanks.listWorkshopBlanks({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      status: query.status,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toWorkshopBlankDto),
      pagination,
    });
  }

  @Post()
  @ApiOrderWorkshopBlankDocs()
  async order(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: OrderWorkshopBlankBodyDto,
  ): Promise<WorkshopBlankDto> {
    return toWorkshopBlankDto(
      await this.blanks.orderWorkshopBlank({
        actor: toVerifiedActor(user),
        ringItemComponentId: body.ringItemComponentId,
        supplierName: body.supplierName,
        unitCostVnd: String(body.unitCostVnd),
        cadReference: body.cadReference,
        expectedAt: body.expectedAt,
      }),
    );
  }

  @Patch(':workshopBlankId')
  @ApiChangeWorkshopBlankDocs()
  async change(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workshopBlankId }: WorkshopBlankParamDto,
    @Body() body: ChangeWorkshopBlankBodyDto,
  ): Promise<WorkshopBlankDto> {
    return toWorkshopBlankDto(
      await this.blanks.changeWorkshopBlank({
        actor: toVerifiedActor(user),
        workshopBlankId,
        supplierName: body.supplierName,
        unitCostVnd: body.unitCostVnd?.toString(),
        cadReference: body.cadReference,
        expectedAt: body.expectedAt,
      }),
    );
  }

  @Post(':workshopBlankId/qc')
  @HttpCode(HttpStatus.OK)
  @ApiCheckWorkshopBlankDocs()
  async check(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workshopBlankId }: WorkshopBlankParamDto,
    @Body() { result, reason }: CheckWorkshopBlankBodyDto,
  ): Promise<WorkshopBlankDto> {
    return toWorkshopBlankDto(
      await this.blanks.checkWorkshopBlank({
        actor: toVerifiedActor(user),
        workshopBlankId,
        result,
        reason,
      }),
    );
  }

  @Post(':workshopBlankId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelWorkshopBlankDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { workshopBlankId }: WorkshopBlankParamDto,
    @Body() { reason }: CancelWorkshopBlankBodyDto,
  ): Promise<WorkshopBlankDto> {
    return toWorkshopBlankDto(
      await this.blanks.cancelWorkshopBlank({
        actor: toVerifiedActor(user),
        workshopBlankId,
        reason,
      }),
    );
  }
}
