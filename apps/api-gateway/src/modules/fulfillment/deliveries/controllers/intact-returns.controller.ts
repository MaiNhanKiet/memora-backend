import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { StaffDeliveriesGrpcClient } from '../../clients/staff-deliveries-grpc.client';
import { ApiReturnIntactDeliveryDocs } from '../docs/deliveries.swagger';
import {
  DeliveryParamDto,
  ReturnIntactDeliveryBodyDto,
} from '../dto/deliveries.request.dto';
import type { StaffDeliveryDto } from '../dto/deliveries.response.dto';
import { toStaffDeliveryDto } from '../mappers/deliveries-http.mapper';

/** What the store staff may write down. Damage, loss and whose fault it is stay with the Manager. */
@ApiTags('fulfillment-deliveries')
@Controller('admin/fulfillment/deliveries')
@RequirePermissions(PERMISSIONS.STORE_HANDOVER)
export class IntactReturnsController {
  constructor(private readonly deliveries: StaffDeliveriesGrpcClient) {}

  @Post(':deliveryId/return-intact')
  @HttpCode(HttpStatus.OK)
  @ApiReturnIntactDeliveryDocs()
  async takeBack(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: DeliveryParamDto,
    @Body() { note }: ReturnIntactDeliveryBodyDto,
  ): Promise<StaffDeliveryDto> {
    return toStaffDeliveryDto(
      await this.deliveries.takeBack({
        actor: toVerifiedActor(user),
        deliveryId,
        condition: 'INTACT',
        note: note ?? undefined,
        byStoreStaff: true,
      }),
    );
  }
}
