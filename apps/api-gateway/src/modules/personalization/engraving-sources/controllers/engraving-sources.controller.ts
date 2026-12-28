import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { EngravingGrpcClient } from '../../clients/engraving-grpc.client';
import {
  ApiCreateEngravingSourceDocs,
  ApiDeleteEngravingSourceDocs,
  ApiDrawEngravingWaveDocs,
  ApiListEngravingSourcesDocs,
  ApiRenameEngravingSourceDocs,
} from '../docs/engraving-sources.swagger';
import {
  CreateEngravingSourceBodyDto,
  ListEngravingSourcesQueryDto,
  RenameEngravingSourceBodyDto,
  type EngravingSourceDto,
} from '../dto/engraving-sources.dto';
import {
  EngravingWaveQueryDto,
  type EngravingWaveDto,
} from '../dto/engraving-wave.dto';
import {
  toEngravingSourceDto,
  toEngravingWaveDto,
} from '../mappers/engraving-sources-http.mapper';

@RequirePermissions(PERMISSIONS.SOURCE_MANAGE)
@ApiTags('engraving-sources')
@Controller('engraving-sources')
export class EngravingSourcesController {
  constructor(private readonly engraving: EngravingGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListEngravingSourcesDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() { sourceType }: ListEngravingSourcesQueryDto,
  ): Promise<EngravingSourceDto[]> {
    const actor = toVerifiedActor(user);
    const { data = [] } = await this.engraving.listSources({
      actor,
      sourceType,
    });
    return data.map(toEngravingSourceDto);
  }

  @Get(':sourceId/wave')
  @Header('Cache-Control', 'private, no-store')
  @ApiDrawEngravingWaveDocs()
  async draw(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sourceId', ParseUUIDPipe) sourceId: string,
    @Query() { style, segmentStartMs }: EngravingWaveQueryDto,
  ): Promise<EngravingWaveDto> {
    const actor = toVerifiedActor(user);
    return toEngravingWaveDto(
      await this.engraving.drawWave({ actor, sourceId, style, segmentStartMs }),
    );
  }

  @Post()
  @ApiCreateEngravingSourceDocs()
  async create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { assetId, name, consentVersion }: CreateEngravingSourceBodyDto,
  ): Promise<EngravingSourceDto> {
    const actor = toVerifiedActor(user);
    return toEngravingSourceDto(
      await this.engraving.createSource({
        actor,
        assetId,
        name,
        consentVersion,
      }),
    );
  }

  @Patch(':sourceId')
  @ApiRenameEngravingSourceDocs()
  async rename(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sourceId', ParseUUIDPipe) sourceId: string,
    @Body() { name }: RenameEngravingSourceBodyDto,
  ): Promise<EngravingSourceDto> {
    const actor = toVerifiedActor(user);
    return toEngravingSourceDto(
      await this.engraving.renameSource({ actor, sourceId, name }),
    );
  }

  @Delete(':sourceId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiDeleteEngravingSourceDocs()
  async delete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sourceId', ParseUUIDPipe) sourceId: string,
  ): Promise<void> {
    await this.engraving.deleteSource({
      actor: toVerifiedActor(user),
      sourceId,
    });
  }
}
