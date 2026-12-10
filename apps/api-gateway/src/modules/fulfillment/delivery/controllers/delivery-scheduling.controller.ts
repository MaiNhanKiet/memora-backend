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
import { DeliveryGrpcClient } from '../../clients/delivery-grpc.client';
import {
  ApiListUnbookedOverdueDeliveries,
  ApiRecordUnbookedOverdueNote,
  ApiUnscheduleDelivery,
} from '../docs/delivery-scheduling.swagger';
import {
  ListUnbookedOverdueQueryDto,
  UnbookedOverdueNoteDto,
  UnscheduleDeliveryDto,
} from '../dto/delivery-scheduling.dto';

/** B5 Store unschedule and B11 30-day unbooked cases (Manager). */
@ApiTags('fulfillment-delivery')
@Controller('admin/fulfillment')
export class DeliverySchedulingController {
  constructor(private readonly client: DeliveryGrpcClient) {}

  @Get('deliveries/unbooked-overdue')
  @RequirePermissions(PERMISSIONS.DELIVERY_ASSIGN)
  @Header('Cache-Control', 'private, no-store')
  @ApiListUnbookedOverdueDeliveries()
  async listUnbookedOverdue(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListUnbookedOverdueQueryDto,
  ) {
    const { page = 1, limit = 20 } = query;
    const result = await this.client.listUnbookedOverdue({
      actor: toVerifiedActor(user),
      page,
      limit,
    });
    return toPaginatedSuccessResponse({
      data: [...(result.items ?? [])],
      pagination: { page, limit, total: result.total ?? 0 },
    });
  }

  @Post('deliveries/unbooked-overdue/:orderId/note')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.DELIVERY_ASSIGN)
  @ApiRecordUnbookedOverdueNote()
  recordUnbookedOverdueNote(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: UnbookedOverdueNoteDto,
  ) {
    return this.client.recordUnbookedOverdueNote({
      actor: toVerifiedActor(user),
      orderId,
      requestId: body.requestId,
      note: body.note,
    });
  }

  @Post('orders/:orderId/delivery-unschedule')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.DELIVERY_REASSIGN)
  @ApiUnscheduleDelivery()
  unschedule(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: UnscheduleDeliveryDto,
  ) {
    return this.client.unscheduleDelivery({
      actor: toVerifiedActor(user),
      orderId,
      requestId: body.requestId,
      reason: body.reason,
      expectedAppointmentId: body.expectedAppointmentId,
    });
  }
}
