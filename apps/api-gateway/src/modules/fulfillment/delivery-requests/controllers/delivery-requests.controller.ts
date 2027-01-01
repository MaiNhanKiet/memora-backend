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
import { DeliveryRequestsGrpcClient } from '../../clients/delivery-requests-grpc.client';
import {
  ApiDecideSameDayDocs,
  ApiListDeliveryRequestsDocs,
  ApiPlanSameDayDocs,
  ApiProposeDeliveryDocs,
  ApiRejectDeliveryRequestDocs,
} from '../docs/delivery-requests.swagger';
import {
  DecideSameDayBodyDto,
  DeliveryRequestParamDto,
  ListDeliveryRequestsQueryDto,
  ProposeDeliveryBodyDto,
  RejectDeliveryRequestBodyDto,
} from '../dto/delivery-requests.request.dto';
import type {
  ListedDeliveryRequestDto,
  SameDayPlanDto,
} from '../dto/delivery-requests.response.dto';
import {
  toListedDeliveryRequestDto,
  toSameDayPlanDto,
} from '../mappers/delivery-requests-http.mapper';

@ApiTags('fulfillment-delivery-requests')
@Controller('admin/fulfillment')
@RequirePermissions(PERMISSIONS.DELIVERY_MANAGE)
export class DeliveryRequestsController {
  constructor(private readonly requests: DeliveryRequestsGrpcClient) {}

  @Get('delivery-requests')
  @Header('Cache-Control', 'private, no-store')
  @ApiListDeliveryRequestsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListDeliveryRequestsQueryDto,
  ): Promise<SuccessResponse<ListedDeliveryRequestDto[]>> {
    const { data = [], pagination } = await this.requests.list({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      requestType: query.requestType,
      status: query.status,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toListedDeliveryRequestDto),
      pagination,
    });
  }

  @Post('delivery-requests/:requestId/propose')
  @HttpCode(HttpStatus.OK)
  @ApiProposeDeliveryDocs()
  async propose(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { requestId }: DeliveryRequestParamDto,
    @Body() { deliveryDate, shift, feeVnd, note }: ProposeDeliveryBodyDto,
  ): Promise<ListedDeliveryRequestDto> {
    return toListedDeliveryRequestDto(
      await this.requests.propose({
        actor: toVerifiedActor(user),
        requestId,
        deliveryDate,
        shift,
        feeVnd: feeVnd == null ? undefined : String(feeVnd),
        note: note ?? undefined,
      }),
    );
  }

  @Post('delivery-requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  @ApiRejectDeliveryRequestDocs()
  async reject(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { requestId }: DeliveryRequestParamDto,
    @Body() { replyNote }: RejectDeliveryRequestBodyDto,
  ): Promise<ListedDeliveryRequestDto> {
    return toListedDeliveryRequestDto(
      await this.requests.reject({
        actor: toVerifiedActor(user),
        requestId,
        replyNote,
      }),
    );
  }

  @Get('same-day-requests/plan')
  @Header('Cache-Control', 'private, no-store')
  @ApiPlanSameDayDocs()
  async planSameDay(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<SameDayPlanDto> {
    return toSameDayPlanDto(
      await this.requests.sameDayPlan({ actor: toVerifiedActor(user) }),
    );
  }

  @Post('same-day-requests/decide')
  @HttpCode(HttpStatus.OK)
  @ApiDecideSameDayDocs()
  async decideSameDay(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { approve, replyNote }: DecideSameDayBodyDto,
  ): Promise<ListedDeliveryRequestDto[]> {
    const { requests = [] } = await this.requests.decideSameDay({
      actor: toVerifiedActor(user),
      approve,
      replyNote: replyNote ?? undefined,
    });
    return requests.map(toListedDeliveryRequestDto);
  }
}
