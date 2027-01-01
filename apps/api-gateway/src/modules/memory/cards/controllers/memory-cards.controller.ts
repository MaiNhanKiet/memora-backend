import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import {
  ApiChooseMemoryTemplateDocs,
  ApiGetMemoryCardDocs,
  ApiGetMemoryContentDocs,
  ApiListMemoryCardsDocs,
  ApiRemoveMemoryPinDocs,
  ApiSaveMemoryContentDocs,
  ApiSetMemoryPinDocs,
  ApiSetMemorySignatureDocs,
} from '../docs/memory-cards.swagger';
import {
  ChooseMemoryTemplateBodyDto,
  MemoryCardParamDto,
  MemoryPinBodyDto,
  MemorySignatureBodyDto,
  SaveMemoryContentBodyDto,
} from '../dto/memory-cards.request.dto';
import type {
  MemoryCardDto,
  MemoryContentDto,
} from '../dto/memory-cards.response.dto';
import {
  toMemoryCardDto,
  toMemoryContentDto,
} from '../mappers/memory-cards-http.mapper';

/** `cardId` is the id of the memory. */
@ApiTags('memory-cards')
@Controller('memory/cards')
export class MemoryCardsController {
  constructor(private readonly memories: MemoryGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListMemoryCardsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() { page, limit }: PaginationQueryDto,
  ): Promise<SuccessResponse<MemoryCardDto[]>> {
    const { items = [], total = 0 } = await this.memories.list({
      actor: toVerifiedActor(user),
      page,
      limit,
    });
    return toPaginatedSuccessResponse({
      data: items.map(toMemoryCardDto),
      pagination: { page, limit, total },
    });
  }

  @Get(':cardId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetMemoryCardDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { cardId }: MemoryCardParamDto,
  ): Promise<MemoryCardDto> {
    return toMemoryCardDto(await this.memories.get(ownOf(user, cardId)));
  }

  @Get(':cardId/contents')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetMemoryContentDocs()
  async content(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { cardId }: MemoryCardParamDto,
  ): Promise<MemoryContentDto> {
    return toMemoryContentDto(await this.memories.content(ownOf(user, cardId)));
  }

  @Put(':cardId/contents')
  @Header('Cache-Control', 'private, no-store')
  @ApiSaveMemoryContentDocs()
  async saveContent(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { cardId }: MemoryCardParamDto,
    @Body() { slots, expectedRevision }: SaveMemoryContentBodyDto,
  ): Promise<MemoryContentDto> {
    return toMemoryContentDto(
      await this.memories.saveContent({
        ...ownOf(user, cardId),
        slots: slots.map(({ key, text, assetId }) => ({ key, text, assetId })),
        expectedRevision,
      }),
    );
  }

  @Put(':cardId/template')
  @Header('Cache-Control', 'private, no-store')
  @ApiChooseMemoryTemplateDocs()
  async chooseTemplate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { cardId }: MemoryCardParamDto,
    @Body() { templateId, expectedRevision }: ChooseMemoryTemplateBodyDto,
  ): Promise<MemoryContentDto> {
    return toMemoryContentDto(
      await this.memories.chooseTemplate({
        ...ownOf(user, cardId),
        templateId,
        expectedRevision,
      }),
    );
  }

  @Put(':cardId/signature')
  @Header('Cache-Control', 'private, no-store')
  @ApiSetMemorySignatureDocs()
  async setSignature(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { cardId }: MemoryCardParamDto,
    @Body() { visible }: MemorySignatureBodyDto,
  ): Promise<MemoryContentDto> {
    return toMemoryContentDto(
      await this.memories.setSignature({ ...ownOf(user, cardId), visible }),
    );
  }

  @Put(':cardId/pin')
  @Header('Cache-Control', 'private, no-store')
  @ApiSetMemoryPinDocs()
  async setPin(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { cardId }: MemoryCardParamDto,
    @Body() { pin }: MemoryPinBodyDto,
  ): Promise<MemoryCardDto> {
    return toMemoryCardDto(
      await this.memories.setPin({ ...ownOf(user, cardId), pin }),
    );
  }

  @Delete(':cardId/pin')
  @Header('Cache-Control', 'private, no-store')
  @ApiRemoveMemoryPinDocs()
  async removePin(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { cardId }: MemoryCardParamDto,
  ): Promise<MemoryCardDto> {
    return toMemoryCardDto(await this.memories.removePin(ownOf(user, cardId)));
  }
}

function ownOf(user: AuthenticatedPrincipal, cardId: string) {
  return { actor: toVerifiedActor(user), memoryId: cardId };
}
