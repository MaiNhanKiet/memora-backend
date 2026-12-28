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
import type { AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { DesignGrpcClient } from '../../clients/design-grpc.client';
import {
  ApiCreateDesignDocs,
  ApiDeleteDesignDocs,
  ApiEstimateCustomRingDocs,
  ApiGetDesignDocs,
  ApiListDesignsDocs,
  ApiUpdateDesignDocs,
} from '../docs/designs.swagger';
import {
  CreateDesignBodyDto,
  EstimateCustomRingBodyDto,
  ListDesignsQueryDto,
  UpdateDesignBodyDto,
} from '../dto/designs.request.dto';
import type {
  CustomRingEstimateDto,
  DesignDto,
} from '../dto/designs.response.dto';
import {
  toCustomRingEstimateDto,
  toDesignDto,
  toDesignFields,
  toEngraving,
  toStone,
} from '../mappers/designs-http.mapper';

@ApiTags('design')
@Controller('designs')
export class DesignsController {
  constructor(private readonly designs: DesignGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListDesignsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListDesignsQueryDto,
  ): Promise<SuccessResponse<DesignDto[]>> {
    const { data = [], pagination } = await this.designs.listDesigns({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      status: query.status,
      designType: query.designType,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toDesignDto),
      pagination,
    });
  }

  @Post()
  @ApiCreateDesignDocs()
  async create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateDesignBodyDto,
  ): Promise<DesignDto> {
    return toDesignDto(
      await this.designs.createDesign({
        actor: toVerifiedActor(user),
        fields: toDesignFields(body),
      }),
    );
  }

  @Post('estimates')
  @HttpCode(HttpStatus.OK)
  @ApiEstimateCustomRingDocs()
  async estimate(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: EstimateCustomRingBodyDto,
  ): Promise<CustomRingEstimateDto> {
    return toCustomRingEstimateDto(
      await this.designs.estimateCustomRing({
        actor: toVerifiedActor(user),
        ringVariantId: body.ringVariantId ?? undefined,
        materialId: body.materialId ?? undefined,
        ringSizeId: body.ringSizeId ?? undefined,
        stones: (body.stones ?? []).map(toStone),
        engravings: (body.engravings ?? []).map(toEngraving),
      }),
    );
  }

  @Get(':designId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetDesignDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
  ): Promise<DesignDto> {
    const actor = toVerifiedActor(user);
    return toDesignDto(await this.designs.getDesign({ actor, designId }));
  }

  @Patch(':designId')
  @ApiUpdateDesignDocs()
  async update(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
    @Body() { expectedUpdatedAt, ...fields }: UpdateDesignBodyDto,
  ): Promise<DesignDto> {
    return toDesignDto(
      await this.designs.updateDesign({
        actor: toVerifiedActor(user),
        designId,
        expectedUpdatedAt: expectedUpdatedAt ?? undefined,
        fields: toDesignFields(fields),
      }),
    );
  }

  @Delete(':designId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiDeleteDesignDocs()
  async delete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('designId', ParseUUIDPipe) designId: string,
  ): Promise<void> {
    await this.designs.deleteDesign({ actor: toVerifiedActor(user), designId });
  }
}
