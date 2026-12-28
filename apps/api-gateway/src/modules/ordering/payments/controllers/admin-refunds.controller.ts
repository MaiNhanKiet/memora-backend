import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { RefundsGrpcClient } from '../../clients/refunds-grpc.client';
import {
  ApiOpenRefundDocs,
  ApiRefundDestinationsDocs,
} from '../docs/admin-payments.swagger';
import { OpenRefundBodyDto } from '../dto/admin-payments.request.dto';
import type {
  RefundDestinationsDto,
  StaffPaymentDto,
} from '../dto/admin-payments.response.dto';
import {
  toRefundDestinationsDto,
  toStaffPaymentDto,
} from '../mappers/admin-payments-http.mapper';

@ApiTags('commerce-admin-payments')
@Controller('admin/orders/:orderId')
@RequirePermissions(PERMISSIONS.ORDER_MANAGE)
export class AdminRefundsController {
  constructor(private readonly refunds: RefundsGrpcClient) {}

  @Get('refund-destinations')
  @Header('Cache-Control', 'private, no-store')
  @ApiRefundDestinationsDocs()
  async destinations(
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<RefundDestinationsDto> {
    return toRefundDestinationsDto(
      await this.refunds.getRefundDestinations({ orderId }),
    );
  }

  @Post('refunds')
  @Header('Cache-Control', 'private, no-store')
  @ApiOpenRefundDocs()
  async open(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() { amountVnd, reason, sourcePaymentId }: OpenRefundBodyDto,
  ): Promise<StaffPaymentDto> {
    return toStaffPaymentDto(
      await this.refunds.openRefund({
        actor: toVerifiedActor(user),
        orderId,
        amountVnd: String(amountVnd),
        reason,
        sourcePaymentId,
      }),
    );
  }
}
