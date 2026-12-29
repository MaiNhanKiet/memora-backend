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
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import type { DepositDto } from '../../../ordering/payments/dto/order-payment.dto';
import { toDepositDto } from '../../../ordering/payments/mappers/order-payment-http.mapper';
import { assertPaymentRedirectUrlsAllowed } from '../../../ordering/payments/payment-redirect-url';
import { ClaimsGrpcClient } from '../../clients/claims-grpc.client';
import {
  ApiAnswerOwnProposalDocs,
  ApiCancelClaimDocs,
  ApiCreateClaimDocs,
  ApiGetOwnClaimDocs,
  ApiGetPickupCodeDocs,
  ApiListClaimableRingsDocs,
  ApiListOwnClaimsDocs,
  ApiPayClaimFeeDocs,
  ApiRenewPickupCodeDocs,
  ApiSendClaimInfoDocs,
} from '../docs/claims.swagger';
import {
  AnswerOwnProposalBodyDto,
  CancelClaimBodyDto,
  ClaimParamDto,
  CreateClaimBodyDto,
  ListOwnClaimsQueryDto,
  PayClaimFeeBodyDto,
  SendClaimInfoBodyDto,
} from '../dto/claims.request.dto';
import type {
  ClaimableRingDto,
  ClaimDto,
  ClaimPickupCodeDto,
  OwnClaimListItemDto,
} from '../dto/claims.response.dto';
import {
  toClaimableRingDto,
  toClaimDto,
  toClaimPickupCodeDto,
  toOwnClaimListItemDto,
} from '../mappers/claims-http.mapper';

/** `claims`: also a guest who only proved an email (AFT-16). */
@ApiTags('after-sales-claims')
@Controller('claims')
export class ClaimsController {
  constructor(
    private readonly claims: ClaimsGrpcClient,
    private readonly config: ConfigService,
  ) {}

  @Get('rings')
  @Header('Cache-Control', 'private, no-store')
  @ApiListClaimableRingsDocs()
  async listRings(
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Promise<ClaimableRingDto[]> {
    const { items = [] } = await this.claims.listRings({
      actor: toVerifiedActor(user),
    });
    return items.map(toClaimableRingDto);
  }

  @Post()
  @ApiCreateClaimDocs()
  async create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateClaimBodyDto,
  ): Promise<ClaimDto> {
    return toClaimDto(
      await this.claims.create({
        actor: toVerifiedActor(user),
        ringItemId: body.ringItemId,
        requestedType: body.requestedType,
        description: body.description,
        evidenceAssetIds: body.evidenceAssetIds ?? undefined,
      }),
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiListOwnClaimsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Query() query: ListOwnClaimsQueryDto,
  ): Promise<SuccessResponse<OwnClaimListItemDto[]>> {
    const { data = [], pagination } = await this.claims.list({
      actor: toActorFromUserOrGuest(user, guest),
      pagination: toGrpcPagination(query),
      open: query.open,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toOwnClaimListItemDto),
      pagination,
    });
  }

  @Get(':claimId')
  @Header('Cache-Control', 'private, no-store')
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiGetOwnClaimDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { claimId }: ClaimParamDto,
  ): Promise<ClaimDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toClaimDto(await this.claims.get({ actor, claimId }));
  }

  @Post(':claimId/evidence')
  @HttpCode(HttpStatus.OK)
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiSendClaimInfoDocs()
  async sendInfo(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { claimId }: ClaimParamDto,
    @Body() { text, evidenceAssetIds }: SendClaimInfoBodyDto,
  ): Promise<ClaimDto> {
    return toClaimDto(
      await this.claims.sendInfo({
        actor: toActorFromUserOrGuest(user, guest),
        claimId,
        text: text ?? undefined,
        evidenceAssetIds: evidenceAssetIds ?? undefined,
      }),
    );
  }

  @Post(':claimId/consent')
  @HttpCode(HttpStatus.OK)
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiAnswerOwnProposalDocs()
  async answer(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { claimId }: ClaimParamDto,
    @Body() { accepted, expectedAmountVnd, reason }: AnswerOwnProposalBodyDto,
  ): Promise<ClaimDto> {
    return toClaimDto(
      await this.claims.answer({
        actor: toActorFromUserOrGuest(user, guest),
        claimId,
        accepted,
        expectedAmountVnd:
          expectedAmountVnd == null ? undefined : String(expectedAmountVnd),
        note: reason ?? undefined,
      }),
    );
  }

  @Post(':claimId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiCancelClaimDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { claimId }: ClaimParamDto,
    @Body() { reason }: CancelClaimBodyDto,
  ): Promise<ClaimDto> {
    return toClaimDto(
      await this.claims.cancel({
        actor: toActorFromUserOrGuest(user, guest),
        claimId,
        reason: reason ?? undefined,
      }),
    );
  }

  @Post(':claimId/payments')
  @Header('Cache-Control', 'private, no-store')
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiPayClaimFeeDocs()
  async payFee(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { claimId }: ClaimParamDto,
    @Body() { returnUrl, cancelUrl }: PayClaimFeeBodyDto,
  ): Promise<DepositDto> {
    assertPaymentRedirectUrlsAllowed(
      { returnUrl, cancelUrl },
      this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [],
    );
    return toDepositDto(
      await this.claims.openPayment({
        actor: toActorFromUserOrGuest(user, guest),
        claimId,
        returnUrl,
        cancelUrl,
      }),
    );
  }

  @Get(':claimId/pickup-code')
  @Header('Cache-Control', 'private, no-store')
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiGetPickupCodeDocs()
  async pickupCode(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { claimId }: ClaimParamDto,
  ): Promise<ClaimPickupCodeDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toClaimPickupCodeDto(
      await this.claims.pickupCode({ actor, claimId }),
    );
  }

  @Post(':claimId/pickup-code')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiAllowGuest({ verified: true, claims: true })
  @ApiRenewPickupCodeDocs()
  async renewPickupCode(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param() { claimId }: ClaimParamDto,
  ): Promise<ClaimPickupCodeDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toClaimPickupCodeDto(
      await this.claims.renewPickupCode({ actor, claimId }),
    );
  }
}
