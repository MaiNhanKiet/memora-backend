import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import { CreateRefundRequestBodyDto } from '../dto';
import {
  ApiCreateRefundRequestDocs,
  ApiReconcilePaymentTransaction,
} from '../docs/payments.swagger';
import {
  toCreateRefundRequestGrpcRequest,
  toReconcilePaymentTransactionGrpcRequest,
} from '../mappers/payments-http.mapper';

@ApiTags('commerce-admin-payments')
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(private readonly orderingClient: OrderingGrpcClient) {}

  // ---------------------------------------------------------------------------
  // [ORDER-023] POST /api/v1/admin/payments/:transactionId/refund-requests
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':transactionId/refund-requests')
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateRefundRequestDocs()
  async createRefundRequest(
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @Body() body: CreateRefundRequestBodyDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.createRefundRequest(
      toCreateRefundRequestGrpcRequest(
        transactionId,
        body,
        toVerifiedActor(user),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-020] POST /api/v1/admin/payments/:transactionId/reconcile
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':transactionId/reconcile')
  @HttpCode(HttpStatus.OK)
  @ApiReconcilePaymentTransaction()
  async reconcilePayment(
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const actor = toVerifiedActor(user);
    return this.orderingClient.reconcilePaymentTransaction(
      toReconcilePaymentTransactionGrpcRequest(transactionId, actor),
    );
  }
}
