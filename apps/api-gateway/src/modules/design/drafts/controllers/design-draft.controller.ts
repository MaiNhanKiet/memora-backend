import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AllowGuest } from '@app/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { PlatformSharingGrpcClient } from '../../../platform/clients/platform-sharing-grpc.client';
import { DesignGrpcClient } from '../../clients/design-grpc.client';
import {
  ApiDuplicateDesignDraftDocs,
  ApiGetDesignDraftDocs,
} from '../docs/design-draft.swagger';
import {
  ApiCreateDesignShareLink,
  ApiPreviewDesignCode,
  ApiRedeemDesignCode,
  ApiRevokeDesignShareLink,
} from '../docs/design-share.swagger';
import {
  CreateDesignShareLinkBodyDto,
  CreateDesignShareLinkResponseDto,
  RevokeDesignShareLinkResponseDto,
} from '../dto';
import { DesignSharePurposeQueryDto } from '../dto/create-design-share-link.request.dto';
import {
  DesignCodeBodyDto,
  RedeemDesignCodeBodyDto,
  type PreviewDesignCodeResponseDto,
  type RedeemDesignCodeResponseDto,
} from '../dto/design-code.dto';
import {
  toCreateDesignShareLinkResponseDto,
  toDuplicateDesignDraftGrpcRequest,
  toGetDesignDraftGrpcRequest,
  toRevokeDesignShareLinkGrpcRequest,
  toRevokeDesignShareLinkResponseDto,
} from '../mappers/draft-http.mapper';

@ApiTags('commerce-design-drafts')
@Controller('design/drafts')
export class DesignDraftController {
  constructor(
    private readonly designClient: DesignGrpcClient,
    private readonly sharingClient: PlatformSharingGrpcClient,
    private readonly configService: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------
  // [DESIG-007] GET /api/v1/design/drafts/:draftId
  // ---------------------------------------------------------------------------
  @AllowGuest({ session: true })
  @Get(':draftId')
  @ApiGetDesignDraftDocs()
  async getDesignDraft(
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @CurrentUser() user?: AuthenticatedPrincipal,
    @CurrentGuest() guest?: GatewayGuest,
  ) {
    const actor = toActorFromUserOrGuest(user, guest);
    return this.designClient.getDesignDraft(
      toGetDesignDraftGrpcRequest(actor, draftId),
    );
  }

  // ---------------------------------------------------------------------------
  // [DESIG-008] POST /api/v1/design/drafts/:draftId/duplicate
  // ---------------------------------------------------------------------------
  @AllowGuest({ session: true })
  @Post(':draftId/duplicate')
  @HttpCode(HttpStatus.CREATED)
  @ApiDuplicateDesignDraftDocs()
  async duplicateDesignDraft(
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Headers('idempotency-key') idempotencyKey?: string,
    @CurrentUser() user?: AuthenticatedPrincipal,
    @CurrentGuest() guest?: GatewayGuest,
  ) {
    const actor = toActorFromUserOrGuest(user, guest);
    return this.designClient.duplicateDesignDraft(
      toDuplicateDesignDraftGrpcRequest(actor, draftId, idempotencyKey),
    );
  }

  // ---------------------------------------------------------------------------
  // [DESIG-009] POST /api/v1/design/drafts/:draftId/share-links
  // ---------------------------------------------------------------------------
  @AllowGuest({ session: true })
  @Post(':draftId/share-links')
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateDesignShareLink()
  async createDesignShareLink(
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body() body: CreateDesignShareLinkBodyDto,
    @CurrentUser() user?: AuthenticatedPrincipal,
    @CurrentGuest() guest?: GatewayGuest,
  ): Promise<CreateDesignShareLinkResponseDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    if (body.purpose === 'DESIGN_CODE') {
      return toCreateDesignShareLinkResponseDto(
        await this.designClient.issueDesignCode({ actor, draftId }),
      );
    }
    const snapshot = await this.designClient.getDesignDraft({
      actor,
      draftId,
      includeSharePreview: true,
    });
    if (!snapshot.sanitizedSnapshotJson) {
      throw new ConflictException(
        'The design draft has no shareable catalog model',
      );
    }
    const link = await this.sharingClient.createShareLink({
      actor,
      ringDesignDraftId: draftId,
      sanitizedSnapshotJson: snapshot.sanitizedSnapshotJson,
      expiresInDays: body.expiresInDays,
    });
    return toCreateDesignShareLinkResponseDto({
      linkId: link.id,
      code: link.shareToken,
      shareUrl:
        this.configService.getOrThrow<string>('apiGateway.webPublicBaseUrl') +
        '/design/shared?code=' +
        encodeURIComponent(link.shareToken),
      status: link.status,
      expiresAt: link.expiresAt,
    });
  }

  @AllowGuest({ session: true })
  @Post('design-code/preview')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiPreviewDesignCode()
  previewDesignCode(
    @Body() body: DesignCodeBodyDto,
    @CurrentUser() user?: AuthenticatedPrincipal,
    @CurrentGuest() guest?: GatewayGuest,
  ): Promise<PreviewDesignCodeResponseDto> {
    return this.designClient.previewDesignCode({
      ...body,
      actor: toActorFromUserOrGuest(user, guest),
    });
  }

  @AllowGuest({ session: true })
  @Post('design-code/redeem')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiRedeemDesignCode()
  redeemDesignCode(
    @Body() body: RedeemDesignCodeBodyDto,
    @CurrentUser() user?: AuthenticatedPrincipal,
    @CurrentGuest() guest?: GatewayGuest,
  ): Promise<RedeemDesignCodeResponseDto> {
    return this.designClient.redeemDesignCode({
      ...body,
      actor: toActorFromUserOrGuest(user, guest),
    });
  }

  // ---------------------------------------------------------------------------
  // [DESIG-010] DELETE /api/v1/design/drafts/:draftId/share-links/:linkId
  // ---------------------------------------------------------------------------
  @AllowGuest({ session: true })
  @Delete(':draftId/share-links/:linkId')
  @HttpCode(HttpStatus.OK)
  @ApiRevokeDesignShareLink()
  async revokeDesignShareLink(
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Query() query: DesignSharePurposeQueryDto,
    @CurrentUser() user?: AuthenticatedPrincipal,
    @CurrentGuest() guest?: GatewayGuest,
  ): Promise<RevokeDesignShareLinkResponseDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    if (query.purpose !== 'DESIGN_CODE') {
      try {
        await this.sharingClient.revokeShareLink({
          actor,
          shareLinkId: linkId,
          expectedRingDesignDraftId: draftId,
        });
        return { success: true, message: 'Share link revoked successfully' };
      } catch (error) {
        if (!(error instanceof HttpException && error.getStatus() === 404))
          throw error;
      }
    }
    const res = await this.designClient.revokeDesignShareLink(
      toRevokeDesignShareLinkGrpcRequest(
        actor,
        draftId,
        linkId,
        query.purpose === 'DESIGN_CODE',
      ),
    );
    return toRevokeDesignShareLinkResponseDto(res);
  }
}
