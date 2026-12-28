import {
  BadRequestException,
  Get,
  Query,
  UploadedFile,
  UseInterceptors,
  Body,
  Controller,
  HttpCode,
  Header,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { RequirePermissions, Roles } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import {
  CreateRefundRequestBodyDto,
  GetReturnRefundLimitQueryDto,
  ReturnRefundLimitDto,
} from '../dto/refund.request.dto';
import {
  ApiCreateRefundRequestDocs,
  ApiReconcilePaymentTransaction,
} from '../docs/payments.swagger';
import {
  toCreateRefundRequestGrpcRequest,
  toReconcilePaymentTransactionGrpcRequest,
} from '../mappers/payments-http.mapper';

import {
  ConfirmRefundSettlementDto,
  ListAdminPaymentsQueryDto,
  RefundSettlementEvidenceDto,
} from '../dto/admin-claim-payments.dto';
import {
  CreateRefundPayoutBodyDto,
  ListRefundDestinationsQueryDto,
  ListRefundPayoutsDto,
  ListRefundPayoutsQueryDto,
  PayoutWalletBalanceDto,
} from '../dto/refund-payouts.dto';
import {
  ApiCreateRefundPayout,
  ApiListRefundDestinations,
  ApiPreviewRefundPayout,
  ApiRefreshRefundPayout,
} from '../docs/refund-payouts.swagger';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import {
  AdminPaymentSummaryDto,
  AdminPaymentSummaryQueryDto,
} from '../dto/admin-payment-summary.dto';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';

import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';

@ApiTags('commerce-admin-payments')
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(
    private readonly orderingClient: OrderingGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  // receipts-summary: declared before any parameter route.
  @Header('Cache-Control', 'private, no-store')
  @Get('summary')
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @ApiOperation({
    summary: 'Settled receipts and refunds of a Vietnam date range',
    description:
      'Counts SUCCEEDED transactions only, placed by the Asia/Ho_Chi_Minh date of completedAt (requestedAt only when completedAt is missing). received = PAYMENT, refunded = REFUND (claim refunds included), net = received - refunded, afterSales = PAYMENT of after-sales claims (part of received). Same permission as GET /admin/payments.',
  })
  @ApiSuccessResponse({ type: AdminPaymentSummaryDto })
  async summary(
    @Query() query: AdminPaymentSummaryQueryDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const summary = await this.orderingClient.getAdminPaymentSummary({
      from: query.from,
      to: query.to,
      groupBy: query.groupBy,
      actor: toVerifiedActor(user),
    });
    return { ...summary, buckets: summary.buckets ?? [] };
  }

  @Header('Cache-Control', 'private, no-store')
  @Get()
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @ApiOperation({
    summary: 'List sales and claim payment transactions',
    description:
      'Succeeded order payments include refundable, the transaction balance after pending and succeeded refunds, and refundableByRingItem, the remaining payment allocation for each ring. Creating a refund for a returned ring also applies a separate limit based on the return receipt and locked Final Quote.',
  })
  async listPayments(
    @Query() query: ListAdminPaymentsQueryDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const includeSettlementEvidence =
      Boolean(query.orderId || query.claimId) &&
      // The decider reads it, and so does the Store staff who uploads it (ORDER_MANAGE_OPERATIONS).
      (await this.permissions.hasAnyPermission(user, [
        PERMISSIONS.CLAIM_DECIDE,
        PERMISSIONS.ORDER_MANAGE_OPERATIONS,
      ]));
    const result = await this.orderingClient.listAdminPayments({
      ...query,
      includeSettlementEvidence,
      actor: toVerifiedActor(user),
    });
    return toPaginatedSuccessResponse({
      data: result.items ?? [],
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total ?? 0,
      },
    });
  }

  @Post(':refundTransactionId/settlement-evidence')
  @Roles('STORE_STAFF')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 3_000_000, files: 1 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Attach private bank transfer evidence to a claim or order cancellation refund',
  })
  @ApiResponse({
    status: 409,
    description:
      'EVIDENCE_EXISTS:<currentRequestId> when evidence already exists and expectedEvidenceRequestId is missing or stale. The response evidenceRequestId (and settlementEvidenceRequestId in the payment list) is the current evidence request id.',
  })
  recordEvidence(
    @Param('refundTransactionId', ParseUUIDPipe) refundTransactionId: string,
    @Body() body: RefundSettlementEvidenceDto,
    @UploadedFile()
    file: { readonly mimetype: string; readonly buffer: Buffer } | undefined,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    if (!file)
      throw new BadRequestException('Bank transfer evidence file is required');
    return this.orderingClient.recordRefundSettlementEvidence({
      ...body,
      refundTransactionId,
      contentType: file.mimetype,
      evidenceBytes: file.buffer,
      actor: toVerifiedActor(user),
    });
  }

  @Post(':refundTransactionId/confirm-settlement')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm a claim or order cancellation refund was transferred',
  })
  confirmSettlement(
    @Param('refundTransactionId', ParseUUIDPipe) refundTransactionId: string,
    @Body() body: ConfirmRefundSettlementDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.confirmRefundSettlement({
      ...body,
      refundTransactionId,
      actor: toVerifiedActor(user),
    });
  }

  // C3 (WP10): accounts that paid the order, for a staff-created refund destination.
  @Header('Cache-Control', 'private, no-store')
  @Get('refund-destinations')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @ApiListRefundDestinations()
  listRefundDestinations(
    @Query() query: ListRefundDestinationsQueryDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.listRefundDestinations({
      orderId: query.orderId,
      actor: toVerifiedActor(user),
    });
  }

  // payout-wallet-and-reconcile: same guard as the payout preview (read only).
  // @Roles('MANAGER') stays until a payout permission exists; see api-gateway-structure.md.
  @Header('Cache-Control', 'private, no-store')
  @Get('payout-balance')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @ApiOperation({
    summary: 'Read the PayOS payout wallet balance (read only)',
    description:
      'Never creates, tops up or moves money and never returns keys or the full account number. Not configured: 200 with configured false and no balance. PayOS unavailable: 503 PAYOUT_BALANCE_UNAVAILABLE. Top-ups are done on my.payos.vn.',
  })
  @ApiSuccessResponse({ type: PayoutWalletBalanceDto })
  payoutBalance(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.orderingClient.getPayoutWalletBalance({
      actor: toVerifiedActor(user),
    });
  }

  // payout-wallet-and-reconcile: payouts to reconcile; each row is checked with refresh.
  @Header('Cache-Control', 'private, no-store')
  @Get('payouts')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @ApiOperation({
    summary: 'List refund payouts to reconcile, oldest first',
    description:
      'Default status filter: SUBMITTING, PROCESSING, UNKNOWN. Read only: check a row with POST /admin/payments/payouts/{payoutId}/refresh; this list never sends a payout. unresolvedCount counts every unresolved payout whatever the filter (badge).',
  })
  @ApiSuccessResponse({ type: ListRefundPayoutsDto })
  async listPayouts(
    @Query() query: ListRefundPayoutsQueryDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<ListRefundPayoutsDto> {
    const result = await this.orderingClient.listRefundPayouts({
      statuses: query.status,
      page: query.page,
      limit: query.limit,
      actor: toVerifiedActor(user),
    });
    return {
      items: result.items ?? [],
      page: result.page,
      limit: result.limit,
      total: result.total ?? 0,
      unresolvedCount: result.unresolvedCount ?? 0,
    };
  }

  // C3 (WP10): same guard as confirm-settlement (one Manager approves any refund amount).
  // @Roles('MANAGER') stays until a payout permission exists; see api-gateway-structure.md.
  @Header('Cache-Control', 'private, no-store')
  @Get(':refundTransactionId/payout-preview')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @ApiPreviewRefundPayout()
  previewPayout(
    @Param('refundTransactionId', ParseUUIDPipe) refundTransactionId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.previewRefundPayout({
      refundTransactionId,
      actor: toVerifiedActor(user),
    });
  }

  @Post(':refundTransactionId/payouts')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateRefundPayout()
  createPayout(
    @Param('refundTransactionId', ParseUUIDPipe) refundTransactionId: string,
    @Body() body: CreateRefundPayoutBodyDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.createRefundPayout({
      refundTransactionId,
      requestId: body.requestId,
      lookupVerificationId: body.lookupVerificationId,
      actor: toVerifiedActor(user),
    });
  }

  @Post('payouts/:payoutId/refresh')
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @HttpCode(HttpStatus.OK)
  @ApiRefreshRefundPayout()
  refreshPayout(
    @Param('payoutId', ParseUUIDPipe) payoutId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.refreshRefundPayout({
      payoutId,
      actor: toVerifiedActor(user),
    });
  }

  @Header('Cache-Control', 'private, no-store')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Get(':transactionId/refund-limit')
  @ApiOperation({
    summary: 'Read the current refund limit for a verified ring return',
  })
  @ApiSuccessResponse({ type: ReturnRefundLimitDto })
  @ApiResponse({
    status: 409,
    description: 'The claim has no matching verified return receipt.',
  })
  async getReturnRefundLimit(
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @Query() query: GetReturnRefundLimitQueryDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const { breakdown, ...limit } =
      await this.orderingClient.getReturnRefundLimit({
        transactionId,
        claimId: query.claimId,
        actor: toVerifiedActor(user),
      });
    // proto3 without loader defaults: a zero amount or a false flag arrives absent.
    return {
      ...limit,
      ...(breakdown && {
        breakdown: {
          ringAmount: breakdown.ringAmount ?? 0,
          maintenancePlanAmount: breakdown.maintenancePlanAmount ?? 0,
          maintenancePlanRefundable:
            breakdown.maintenancePlanRefundable ?? false,
          maintenancePlanUsed: breakdown.maintenancePlanUsed ?? false,
        },
      }),
    };
  }

  // [ORDER-023] POST /api/v1/admin/payments/:transactionId/refund-requests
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
