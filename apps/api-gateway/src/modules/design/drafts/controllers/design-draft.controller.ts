import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AllowGuest } from '@app/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { DesignGrpcClient } from '../../clients/design-grpc.client';
import {
  ApiDuplicateDesignDraftDocs,
  ApiGetDesignDraftDocs,
} from '../docs/design-draft.swagger';
import {
  ApiPreviewDesignCode,
  ApiRedeemDesignCode,
} from '../docs/design-code.swagger';
import {
  DesignCodeBodyDto,
  RedeemDesignCodeBodyDto,
  type PreviewDesignCodeResponseDto,
  type RedeemDesignCodeResponseDto,
} from '../dto/design-code.dto';
import {
  toDuplicateDesignDraftGrpcRequest,
  toGetDesignDraftGrpcRequest,
} from '../mappers/draft-http.mapper';

@ApiTags('commerce-design-drafts')
@Controller('design/drafts')
export class DesignDraftController {
  constructor(private readonly designClient: DesignGrpcClient) {}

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
}
