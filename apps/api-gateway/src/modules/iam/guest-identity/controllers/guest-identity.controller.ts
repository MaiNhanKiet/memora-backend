import {
  Body,
  ConflictException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, SuccessMessage, type SuccessResponse } from '@app/common';
import {
  GUEST_ORDER_SYNC_ERROR,
  GUEST_ORDER_SYNC_STATUS,
  type GetMyGuestOrderSyncResponse,
} from '@app/contracts';
import type { Request } from 'express';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { OrderingGrpcClient } from '../../../ordering/clients/ordering-grpc.client';
import { AuthRateLimit } from '../../auth/decorators/auth-rate-limit.decorator';
import type { GatewayAuthenticatedPrincipal } from '../../auth/gateway-principal';
import { IamGrpcClient } from '../../clients/iam-grpc.client';
import { clientIpOf } from '../../../../common/http/trusted-client-ip';
import { ConfirmGuestVerificationRequestDto } from '../dto/request/confirm-guest-verification.request.dto';
import { LinkGuestIdentityRequestDto } from '../dto/request/link-guest-identity.request.dto';
import { RequestGuestVerificationRequestDto } from '../dto/request/request-guest-verification.request.dto';
import { SyncGuestOrdersRequestDto } from '../dto/request/sync-guest-orders.request.dto';
import type {
  GuestOrderSummaryDto,
  GuestOrderSyncStateDto,
} from '../dto/response/guest-order-sync.response.dto';
import { toGuestOrderSummary } from '../mappers/guest-order-sync-http.mapper';
import type {
  CustomerIdentityProjectionDto,
  GuestSessionResponseDto,
  GuestVerificationChallengeResponseDto,
  GuestVerificationProofResponseDto,
  LinkedGuestIdentityResponseDto,
  MyCustomerIdentityResponseDto,
} from '../dto/response/guest-verification.response.dto';
import {
  ApiConfirmGuestVerificationDocs,
  ApiCreateGuestSessionDocs,
  ApiGetMyCustomerIdentityDocs,
  ApiLinkGuestIdentityDocs,
  ApiListMyGuestOrdersDocs,
  ApiRequestGuestVerificationDocs,
  ApiSyncMyGuestOrdersDocs,
} from '../docs/guest-identity.swagger';

@ApiTags('Guest identity')
@Controller('identities')
export class GuestIdentityController {
  private readonly logger = new Logger(GuestIdentityController.name);

  constructor(
    private readonly iam: IamGrpcClient,
    private readonly ordering: OrderingGrpcClient,
  ) {}

  @Post('guest/sessions')
  @Public()
  @AuthRateLimit(20, 60)
  @HttpCode(201)
  @ApiCreateGuestSessionDocs()
  createSession(@Req() request: Request): Promise<GuestSessionResponseDto> {
    return this.iam.createGuestSession(clientIpOf(request) ?? '');
  }

  @Post('guest/verify/request')
  @Public()
  @AuthRateLimit(5, 15)
  @HttpCode(202)
  @SuccessMessage('Verification code sent')
  @ApiRequestGuestVerificationDocs()
  requestVerification(
    @Body() body: RequestGuestVerificationRequestDto,
    @Req() request: Request,
  ): Promise<GuestVerificationChallengeResponseDto> {
    return this.iam.requestGuestIdentityVerification(
      body.contactEmail,
      clientIpOf(request) ?? '',
    );
  }

  @Post('guest/verify/confirm')
  @Public()
  @AuthRateLimit(10, 15)
  @HttpCode(200)
  @ApiConfirmGuestVerificationDocs()
  confirmVerification(
    @Body() body: ConfirmGuestVerificationRequestDto,
    @Headers('x-guest-session') guestSessionToken?: string,
  ): Promise<GuestVerificationProofResponseDto> {
    return this.iam.confirmGuestIdentityVerification(
      body.challengeId,
      body.otp,
      guestSessionToken,
    );
  }

  @Get('me')
  @ApiGetMyCustomerIdentityDocs()
  async getMyIdentity(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
  ): Promise<MyCustomerIdentityResponseDto> {
    const credential = requireCredential(principal);
    const result = await this.iam.getMyCustomerIdentity(credential);
    return {
      primary:
        result.primary === undefined ? null : toProjection(result.primary),
      guestOrderSync: await this.readGuestOrderSync(principal, credential),
    };
  }

  /**
   * Plan iam-guest-order-sync: orders of the earlier guest identity of the account
   * email, while the sync is PENDING. IAM picks the guest identity from the verified
   * access token; nothing in the request selects it. 409 GUEST_ORDER_SYNC_NOT_PENDING
   * otherwise.
   */
  @Get('me/guest-orders')
  @ApiListMyGuestOrdersDocs()
  async listMyGuestOrders(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
    @Query() query: PaginationQueryDto,
  ): Promise<SuccessResponse<GuestOrderSummaryDto[]>> {
    const credential = requireCredential(principal);
    const guestIdentityId = requirePendingGuest(
      await this.iam.getMyGuestOrderSync(credential),
    );
    const result = await this.ordering.listGuestIdentityOrders({
      actor: toVerifiedActor(principal),
      guestCustomerIdentityId: guestIdentityId,
      page: query.page,
      limit: query.limit,
    });
    const page = result.page ?? query.page;
    const limit = result.limit ?? query.limit;
    const total = result.total ?? 0;
    return toPaginatedSuccessResponse({
      data: (result.items ?? []).map(toGuestOrderSummary),
      pagination: {
        page,
        limit,
        total,
        totalPages: total <= 0 ? 0 : Math.ceil(total / limit),
      },
    });
  }

  /**
   * Plan iam-guest-order-sync: links the pending guest identity as the caller's
   * primary identity (no OTP: the account email is verified and equal to the guest
   * email). Takes effect on the caller's next request: no token refresh is needed.
   */
  @Post('me/guest-orders/sync')
  @HttpCode(200)
  @ApiSyncMyGuestOrdersDocs()
  syncMyGuestOrders(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
    @Body() body: SyncGuestOrdersRequestDto,
  ): Promise<LinkedGuestIdentityResponseDto> {
    return this.iam.syncMyGuestOrders(
      requireCredential(principal),
      body.requestId,
    );
  }

  @Post('link-account')
  @HttpCode(200)
  @ApiLinkGuestIdentityDocs()
  linkAccount(
    @CurrentUser() principal: GatewayAuthenticatedPrincipal | undefined,
    @Body() body: LinkGuestIdentityRequestDto,
  ): Promise<LinkedGuestIdentityResponseDto> {
    return this.iam.linkGuestIdentityToMyAccount(
      requireCredential(principal),
      body.guestProof,
    );
  }

  /**
   * NONE without any call unless IAM flagged this request's principal as pending.
   * orderCount is best effort: a Commerce failure must not break this read.
   */
  private async readGuestOrderSync(
    principal: GatewayAuthenticatedPrincipal | undefined,
    credential: string,
  ): Promise<GuestOrderSyncStateDto> {
    if (principal?.guestOrderSyncPending !== true) {
      return { status: GUEST_ORDER_SYNC_STATUS.NONE };
    }
    const state = await this.iam.getMyGuestOrderSync(credential);
    const guestIdentityId = state.guestCustomerIdentityId;
    if (
      state.status !== GUEST_ORDER_SYNC_STATUS.PENDING ||
      guestIdentityId === undefined ||
      guestIdentityId === ''
    ) {
      return { status: GUEST_ORDER_SYNC_STATUS.NONE };
    }
    try {
      const orders = await this.ordering.listGuestIdentityOrders({
        actor: toVerifiedActor(principal),
        guestCustomerIdentityId: guestIdentityId,
        page: 1,
        limit: 1,
      });
      return {
        status: GUEST_ORDER_SYNC_STATUS.PENDING,
        orderCount: orders.total ?? 0,
      };
    } catch {
      this.logger.warn('Guest order count unavailable');
      return { status: GUEST_ORDER_SYNC_STATUS.PENDING };
    }
  }
}

function requirePendingGuest(state: GetMyGuestOrderSyncResponse): string {
  const id = state.guestCustomerIdentityId;
  if (
    state.status !== GUEST_ORDER_SYNC_STATUS.PENDING ||
    id === undefined ||
    id === ''
  ) {
    throw new ConflictException(GUEST_ORDER_SYNC_ERROR.NOT_PENDING);
  }
  return id;
}

function requireCredential(
  principal: GatewayAuthenticatedPrincipal | undefined,
): string {
  if (principal === undefined) {
    throw new UnauthorizedException();
  }
  return principal.accessCredential;
}

function toProjection(
  identity: CustomerIdentityProjectionDto,
): CustomerIdentityProjectionDto {
  return {
    id: identity.id,
    contactEmail: identity.contactEmail,
    isPrimaryForUser: identity.isPrimaryForUser,
    ...(identity.displayName === undefined
      ? {}
      : { displayName: identity.displayName }),
    ...(identity.emailVerifiedAt === undefined
      ? {}
      : { emailVerifiedAt: identity.emailVerifiedAt }),
    ...(identity.accountLinkedAt === undefined
      ? {}
      : { accountLinkedAt: identity.accountLinkedAt }),
  };
}
