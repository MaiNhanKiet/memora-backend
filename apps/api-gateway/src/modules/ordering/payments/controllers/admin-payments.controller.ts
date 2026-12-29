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
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { RefundsGrpcClient } from '../../clients/refunds-grpc.client';
import {
  ApiConfirmManualRefundDocs,
  ApiListAdminPaymentsDocs,
  ApiMarkPayoutFailedDocs,
  ApiPaymentSummaryDocs,
  ApiPayoutBalanceDocs,
  ApiPreviewPayoutDocs,
  ApiRefreshPaymentDocs,
  ApiSendPayoutDocs,
} from '../docs/admin-payments.swagger';
import {
  ConfirmManualRefundBodyDto,
  ListAdminPaymentsQueryDto,
  MarkPayoutFailedBodyDto,
  PaymentSummaryQueryDto,
  SendPayoutBodyDto,
} from '../dto/admin-payments.request.dto';
import type {
  PaymentSummaryDto,
  PayoutAccountDto,
  PayoutPreviewDto,
  StaffPaymentDto,
} from '../dto/admin-payments.response.dto';
import {
  toPaymentSummaryDto,
  toPayoutAccountDto,
  toPayoutPreviewDto,
  toStaffPaymentDto,
} from '../mappers/admin-payments-http.mapper';
import { PaymentEventsService } from '../services/payment-events.service';

@ApiTags('commerce-admin-payments')
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(
    private readonly refunds: RefundsGrpcClient,
    private readonly events: PaymentEventsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ORDER_READ)
  @Header('Cache-Control', 'private, no-store')
  @ApiListAdminPaymentsDocs()
  async list(
    @Query() query: ListAdminPaymentsQueryDto,
  ): Promise<SuccessResponse<StaffPaymentDto[]>> {
    const { data = [], pagination } = await this.refunds.listPayments({
      pagination: toGrpcPagination(query),
      paymentType: query.type,
      status: query.status,
      search: query.search,
      from: query.from,
      to: query.to,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toStaffPaymentDto),
      pagination,
    });
  }

  @Get('summary')
  @RequirePermissions(PERMISSIONS.ORDER_READ)
  @Header('Cache-Control', 'private, no-store')
  @ApiPaymentSummaryDocs()
  async summary(
    @Query() { from, to }: PaymentSummaryQueryDto,
  ): Promise<PaymentSummaryDto> {
    return toPaymentSummaryDto(
      await this.refunds.getPaymentSummary({ from, to }),
    );
  }

  @Get('payout-balance')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiPayoutBalanceDocs()
  async payoutBalance(): Promise<PayoutAccountDto> {
    return toPayoutAccountDto(await this.refunds.getPayoutAccount());
  }

  @Get(':paymentId/payout-preview')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiPreviewPayoutDocs()
  async previewPayout(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ): Promise<PayoutPreviewDto> {
    return toPayoutPreviewDto(
      await this.refunds.previewPayout({
        actor: toVerifiedActor(user),
        paymentId,
      }),
    );
  }

  @Post(':paymentId/payouts')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiSendPayoutDocs()
  async sendPayout(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() { confirmAccountName }: SendPayoutBodyDto,
  ): Promise<StaffPaymentDto> {
    return toStaffPaymentDto(
      await this.refunds.sendPayout({
        actor: toVerifiedActor(user),
        paymentId,
        confirmAccountName,
      }),
    );
  }

  @Post(':paymentId/refresh')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiRefreshPaymentDocs()
  async refresh(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ): Promise<StaffPaymentDto> {
    const payment = await this.refunds.refreshPayment({
      actor: toVerifiedActor(user),
      paymentId,
    });
    // The webhook changes nothing any more, and the page of the customer still waits for it.
    const paidStatus =
      payment.paymentType === 'DEPOSIT'
        ? 'PROCESSING'
        : 'READY_FOR_FULFILLMENT';
    if (
      payment.paymentType !== 'REFUND' &&
      payment.status === 'SUCCEEDED' &&
      payment.orderStatus === paidStatus
    ) {
      this.events.emitPaymentSucceeded({
        orderId: payment.orderId,
        transactionId: payment.paymentId,
        status: payment.status,
        amount: Number(payment.amountVnd),
      });
    }
    return toStaffPaymentDto(payment);
  }

  @Post(':paymentId/confirm-settlement')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiConfirmManualRefundDocs()
  async confirmManualRefund(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() { transactionCode, evidenceAssetId }: ConfirmManualRefundBodyDto,
  ): Promise<StaffPaymentDto> {
    return toStaffPaymentDto(
      await this.refunds.confirmManualRefund({
        actor: toVerifiedActor(user),
        paymentId,
        transactionCode,
        evidenceAssetId,
      }),
    );
  }

  @Post(':paymentId/mark-failed')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @Header('Cache-Control', 'private, no-store')
  @ApiMarkPayoutFailedDocs()
  async markFailed(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() { note }: MarkPayoutFailedBodyDto,
  ): Promise<StaffPaymentDto> {
    return toStaffPaymentDto(
      await this.refunds.markPayoutFailed({
        actor: toVerifiedActor(user),
        paymentId,
        note,
      }),
    );
  }
}
