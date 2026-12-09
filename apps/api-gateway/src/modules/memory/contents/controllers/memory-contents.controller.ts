import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import {
  InitiateMediaUploadDto,
  MemoryUnlockDto,
  UpdateCardContentsDto,
} from '../dto/memory-content.dto';
import {
  ApiInitiateMediaUploadDocs,
  ApiListCardContentsDocs,
  ApiUnlockCardContentsDocs,
  ApiUpdateCardContentsDocs,
} from '../docs/memory-contents.swagger';
import { toUpdateCardContentsGrpcRequest } from '../mappers/memory-contents-http.mapper';
import { withCardTemplate } from '../../templates/mappers/memory-template-http.mapper';

@ApiTags('Memory Contents')
@Controller('memory/cards/:cardId')
export class MemoryContentsController {
  constructor(private readonly memoryClient: MemoryGrpcClient) {}

  // ---------------------------------------------------------------------------
  // [MEMOR-007] GET /api/v1/memory/cards/:cardId/contents
  // ---------------------------------------------------------------------------
  @Get('contents')
  @Header('Cache-Control', 'private, no-store')
  @ApiListCardContentsDocs()
  async listContents(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Headers('x-memory-unlock') unlockToken?: string,
  ) {
    const actor = toVerifiedActor(principal);
    return withCardTemplate(
      await this.memoryClient.listCardContents({
        actor,
        cardId,
        unlockToken,
      }),
    );
  }

  @Post('contents/unlock')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiUnlockCardContentsDocs()
  unlockContents(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() body: MemoryUnlockDto,
  ) {
    return this.memoryClient.unlockCardContents({
      actor: toVerifiedActor(principal),
      cardId,
      pin: body.pin,
    });
  }

  // ---------------------------------------------------------------------------
  // [MEMOR-008] PUT /api/v1/memory/cards/:cardId/contents
  // ---------------------------------------------------------------------------
  @Put('contents')
  @HttpCode(HttpStatus.OK)
  @ApiUpdateCardContentsDocs()
  async updateContents(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() body: UpdateCardContentsDto,
  ) {
    const actor = toVerifiedActor(principal);
    return this.memoryClient.updateCardContents(
      toUpdateCardContentsGrpcRequest(actor, cardId, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [MEMOR-009] POST /api/v1/memory/cards/:cardId/media/initiate
  // ---------------------------------------------------------------------------
  @Post('media/initiate')
  @HttpCode(HttpStatus.OK)
  @ApiInitiateMediaUploadDocs()
  async initiateMediaUpload(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() body: InitiateMediaUploadDto,
  ) {
    const actor = toVerifiedActor(principal);
    return this.memoryClient.initiateMediaUpload({
      actor,
      cardId,
      fileName: body.fileName,
      contentType: body.contentType,
      fileSize: body.fileSize,
    });
  }
}
