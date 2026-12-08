import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { PersonalizationGrpcClient } from '../../clients/personalization-grpc.client';
import {
  ApiApproveDesignDocs,
  ApiGetPlacementDocs,
  ApiSavePlacementDocs,
  ApiSubmitDesignDocs,
  ApiValidatePlacementDocs,
} from '../docs/placement.swagger';
import {
  ApproveDesignRequestDto,
  PlacementRequestDto,
  SavePlacementRequestDto,
  SubmitDesignRequestDto,
  type DesignTransitionResponseDto,
  type PlacementResponseDto,
  type ValidatePlacementResponseDto,
} from '../dto/placement.dto';
import {
  toDesignTransitionResponse,
  toPlacementInput,
  toPlacementResponse,
  toValidatePlacementResponse,
} from '../mappers/placement-http.mapper';

@ApiTags('design-placement')
@Controller('orders/:orderId/items/:ringItemId')
@RequirePermissions(PERMISSIONS.DESIGN_SUBMIT_OWN)
export class PlacementController {
  constructor(
    private readonly personalizationClient: PersonalizationGrpcClient,
  ) {}

  // [PERSO-015] GET /api/v1/orders/:orderId/items/:ringItemId/placement
  @Get('placement')
  @ApiGetPlacementDocs()
  async getPlacement(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PlacementResponseDto> {
    // The preview URL is a short-lived credential: never cache it.
    response.setHeader('Cache-Control', 'no-store');
    return toPlacementResponse(
      await this.personalizationClient.getPlacement({
        actor: toVerifiedActor(principal),
        orderId,
        ringItemId,
      }),
    );
  }

  // [PERSO-017] POST /api/v1/orders/:orderId/items/:ringItemId/placement/validate
  @Post('placement/validate')
  @HttpCode(HttpStatus.OK)
  @ApiValidatePlacementDocs()
  async validatePlacement(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: PlacementRequestDto,
  ): Promise<ValidatePlacementResponseDto> {
    return toValidatePlacementResponse(
      await this.personalizationClient.validatePlacement({
        actor: toVerifiedActor(principal),
        orderId,
        ringItemId,
        placement: toPlacementInput(body),
      }),
    );
  }

  // [PERSO-016] PUT /api/v1/orders/:orderId/items/:ringItemId/placement
  @Put('placement')
  @HttpCode(HttpStatus.OK)
  @ApiSavePlacementDocs()
  async savePlacement(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: SavePlacementRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PlacementResponseDto> {
    response.setHeader('Cache-Control', 'no-store');
    return toPlacementResponse(
      await this.personalizationClient.savePlacement({
        actor: toVerifiedActor(principal),
        orderId,
        ringItemId,
        placement: toPlacementInput(body),
        expectedVersionId: body.expectedVersionId,
      }),
    );
  }

  // [PERSO-018] POST /api/v1/orders/:orderId/items/:ringItemId/customer-approvals
  @Post('customer-approvals')
  @HttpCode(HttpStatus.OK)
  @ApiApproveDesignDocs()
  async approveDesign(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: ApproveDesignRequestDto,
  ): Promise<DesignTransitionResponseDto> {
    return toDesignTransitionResponse(
      await this.personalizationClient.approveDesign({
        actor: toVerifiedActor(principal),
        orderId,
        ringItemId,
        ringItemVersionId: body.ringItemVersionId,
        placementHash: body.placementHash,
      }),
    );
  }

  // [PERSO-019] POST /api/v1/orders/:orderId/items/:ringItemId/submit-review
  @Post('submit-review')
  @HttpCode(HttpStatus.OK)
  @ApiSubmitDesignDocs()
  async submitReview(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: SubmitDesignRequestDto,
  ): Promise<DesignTransitionResponseDto> {
    return toDesignTransitionResponse(
      await this.personalizationClient.submitDesignForReview({
        actor: toVerifiedActor(principal),
        orderId,
        ringItemId,
        ringItemVersionId: body.ringItemVersionId,
        ...(body.expectedPlacementHash
          ? { expectedPlacementHash: body.expectedPlacementHash }
          : {}),
      }),
    );
  }
}
