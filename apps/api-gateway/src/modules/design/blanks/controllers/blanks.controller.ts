import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { BlankGrpcClient } from '../../clients/blank-grpc.client';
import type { DesignDto } from '../../designs/dto/designs.response.dto';
import { toDesignDto } from '../../designs/mappers/designs-http.mapper';
import {
  ApiGetBlankGenerationDocs,
  ApiGetShapeTalkDocs,
  ApiSelectBlankVersionDocs,
  ApiSendShapeMessageDocs,
  ApiStartBlankGenerationDocs,
} from '../docs/blanks.swagger';
import {
  SendShapeMessageBodyDto,
  StartBlankGenerationBodyDto,
} from '../dto/blanks.request.dto';
import type {
  BlankGenerationDto,
  ShapeTalkDto,
} from '../dto/blanks.response.dto';
import {
  toBlankGenerationDto,
  toShapeTalkDto,
} from '../mappers/blanks-http.mapper';

@ApiTags('design')
@Controller('designs/:designId')
export class BlanksController {
  constructor(private readonly blanks: BlankGrpcClient) {}

  @Get('shape-chat')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetShapeTalkDocs()
  async getTalk(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
  ): Promise<ShapeTalkDto> {
    const actor = toVerifiedActor(user);
    return toShapeTalkDto(await this.blanks.getShapeTalk({ actor, designId }));
  }

  @Post('shape-chat')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiSendShapeMessageDocs()
  async send(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
    @Body() { message, answers }: SendShapeMessageBodyDto,
  ): Promise<ShapeTalkDto> {
    return toShapeTalkDto(
      await this.blanks.sendShapeMessage({
        actor: toVerifiedActor(user),
        designId,
        message: message ?? undefined,
        answers: (answers ?? []).map(({ field, value, label }) => ({
          field,
          value,
          label: label ?? undefined,
        })),
      }),
    );
  }

  @Post('blank-generations')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiStartBlankGenerationDocs()
  async generate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
    @Body() { referenceAssetId }: StartBlankGenerationBodyDto,
  ): Promise<BlankGenerationDto> {
    return toBlankGenerationDto(
      await this.blanks.startBlankGeneration({
        actor: toVerifiedActor(user),
        designId,
        referenceAssetId: referenceAssetId ?? undefined,
      }),
    );
  }

  @Get('blank-generations/current')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetBlankGenerationDocs()
  async getGeneration(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
  ): Promise<BlankGenerationDto> {
    const actor = toVerifiedActor(user);
    return toBlankGenerationDto(
      await this.blanks.getBlankGeneration({ actor, designId }),
    );
  }

  @Post('blank-versions/:glbAssetId/select')
  @HttpCode(HttpStatus.OK)
  @ApiSelectBlankVersionDocs()
  async select(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
    @Param('glbAssetId', ParseUUIDPipe) glbAssetId: string,
  ): Promise<DesignDto> {
    const actor = toVerifiedActor(user);
    return toDesignDto(
      await this.blanks.selectBlankVersion({ actor, designId, glbAssetId }),
    );
  }
}
