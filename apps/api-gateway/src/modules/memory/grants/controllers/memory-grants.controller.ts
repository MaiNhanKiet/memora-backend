import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { Public } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import { MemoryUnlockDto } from '../../contents/dto/memory-content.dto';
import { withCardTemplate } from '../../templates/mappers/memory-template-http.mapper';
import {
  ClaimInvitationDto,
  CreateAccessGrantDto,
  RedeemInvitationDto,
  RequestInvitationChallengeDto,
} from '../dto/memory-grant.dto';
import {
  ApiClaimInvitationDocs,
  ApiCreateAccessGrantDocs,
  ApiGetMemoryBySessionDocs,
  ApiListAccessGrantsDocs,
  ApiListSharedCardContentsDocs,
  ApiRedeemInvitationDocs,
  ApiRequestInvitationChallengeDocs,
  ApiRevokeAccessGrantDocs,
  ApiUnlockMemoryBySessionDocs,
  ApiUnlockSharedCardDocs,
} from '../docs/memory-grants.swagger';

@ApiTags('Memory Sharing & Access')
@Controller('memory')
export class MemoryGrantsController {
  constructor(private readonly memoryClient: MemoryGrpcClient) {}

  // ---------------------------------------------------------------------------
  // [MEMOR-010] POST /api/v1/memory/cards/:cardId/grants
  // ---------------------------------------------------------------------------
  @Post('cards/:cardId/grants')
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateAccessGrantDocs()
  async createAccessGrant(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() body: CreateAccessGrantDto,
  ) {
    const actor = toVerifiedActor(principal);
    return this.memoryClient.createAccessGrant({
      actor,
      cardId,
      granteeEmail: body.granteeEmail,
      ttlDays: body.ttlDays,
    });
  }

  // ---------------------------------------------------------------------------
  // [MEMOR-011] GET /api/v1/memory/cards/:cardId/grants
  // ---------------------------------------------------------------------------
  @Get('cards/:cardId/grants')
  @ApiListAccessGrantsDocs()
  async listAccessGrants(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
  ) {
    const actor = toVerifiedActor(principal);
    return this.memoryClient.listAccessGrants({
      actor,
      cardId,
    });
  }

  // ---------------------------------------------------------------------------
  // [MEMOR-012] DELETE /api/v1/memory/cards/:cardId/grants/:grantId
  // ---------------------------------------------------------------------------
  @Delete('cards/:cardId/grants/:grantId')
  @HttpCode(HttpStatus.OK)
  @ApiRevokeAccessGrantDocs()
  async revokeAccessGrant(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Param('grantId', ParseUUIDPipe) grantId: string,
  ) {
    const actor = toVerifiedActor(principal);
    return this.memoryClient.revokeAccessGrant({
      actor,
      cardId,
      grantId,
    });
  }

  // ---------------------------------------------------------------------------
  // [MEMOR-013] POST /api/v1/memory/invitations/redeem
  // ---------------------------------------------------------------------------
  @Public()
  @Post('invitations/redeem')
  @HttpCode(HttpStatus.OK)
  @ApiRedeemInvitationDocs()
  @Header('Cache-Control', 'private, no-store')
  async redeemInvitation(
    @Body() body: RedeemInvitationDto,
    @CurrentUser() principal?: AuthenticatedPrincipal,
  ) {
    const actor = principal ? toVerifiedActor(principal) : undefined;
    return this.memoryClient.redeemInvitation({
      invitationToken: body.invitationToken,
      challengeId: body.challengeId,
      otp: body.otp,
      actor,
    });
  }

  @Public()
  @Post('invitations/challenge')
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'private, no-store')
  @ApiRequestInvitationChallengeDocs()
  requestInvitationChallenge(@Body() body: RequestInvitationChallengeDto) {
    return this.memoryClient.requestInvitationChallenge({
      invitationToken: body.invitationToken,
    });
  }

  // ---------------------------------------------------------------------------
  // [MEMOR-014] GET /api/v1/memory/access/:accessSessionId
  // ---------------------------------------------------------------------------
  @Public()
  @Get('access/:accessSessionId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetMemoryBySessionDocs()
  async getMemoryBySession(
    @Param('accessSessionId', ParseUUIDPipe) accessSessionId: string,
    @Headers('x-memory-unlock') unlockToken?: string,
  ) {
    return withCardTemplate(
      await this.memoryClient.getMemoryBySession({
        accessSessionId,
        unlockToken,
      }),
    );
  }

  @Public()
  @Post('access/:accessSessionId/unlock')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiUnlockMemoryBySessionDocs()
  unlockContents(
    @Param('accessSessionId', ParseUUIDPipe) accessSessionId: string,
    @Body() body: MemoryUnlockDto,
  ) {
    return this.memoryClient.unlockMemoryBySession({
      accessSessionId,
      pin: body.pin,
    });
  }

  // ---------------------------------------------------------------------------
  // POST /api/v1/memory/invitations/claim (app: link the invitation to the account)
  // ---------------------------------------------------------------------------
  @Post('invitations/claim')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.MEMORY_MANAGE_OWN)
  @Header('Cache-Control', 'private, no-store')
  @ApiClaimInvitationDocs()
  claimInvitation(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: ClaimInvitationDto,
  ) {
    return this.memoryClient.claimInvitation({
      actor: toVerifiedActor(principal),
      invitationToken: body.invitationToken,
    });
  }

  // ---------------------------------------------------------------------------
  // Shared card on the app (grant linked to the signed-in account)
  // ---------------------------------------------------------------------------
  @Post('shared-cards/:cardId/unlock')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.MEMORY_MANAGE_OWN)
  @Header('Cache-Control', 'private, no-store')
  @ApiUnlockSharedCardDocs()
  unlockSharedCard(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() body: MemoryUnlockDto,
  ) {
    return this.memoryClient.unlockSharedCardContents({
      actor: toVerifiedActor(principal),
      cardId,
      pin: body.pin,
    });
  }

  @Get('shared-cards/:cardId/contents')
  @RequirePermissions(PERMISSIONS.MEMORY_MANAGE_OWN)
  @Header('Cache-Control', 'private, no-store')
  @ApiListSharedCardContentsDocs()
  async listSharedCardContents(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Headers('x-memory-unlock') unlockToken?: string,
  ) {
    return withCardTemplate(
      await this.memoryClient.listSharedCardContents({
        actor: toVerifiedActor(principal),
        cardId,
        unlockToken,
      }),
    );
  }
}
