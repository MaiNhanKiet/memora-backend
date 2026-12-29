import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import {
  ApiCreateTemplateDocs,
  ApiGetTemplateDocs,
  ApiListTemplatesDocs,
  ApiUpdateTemplateDocs,
} from '../docs/memory-templates.swagger';
import {
  CreateMemoryTemplateBodyDto,
  ListMemoryTemplatesQueryDto,
  MemoryTemplateParamDto,
  UpdateMemoryTemplateBodyDto,
  type ManagedMemoryTemplateDto,
} from '../dto/memory-templates.dto';
import {
  toManagedTemplateDto,
  toSlot,
} from '../mappers/memory-templates-http.mapper';

@ApiTags('memory-admin-templates')
@Controller('admin/memory/templates')
@RequirePermissions(PERMISSIONS.CATALOG_MANAGE)
export class ManageMemoryTemplatesController {
  constructor(private readonly memories: MemoryGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListTemplatesDocs()
  async list(
    @Query() { active }: ListMemoryTemplatesQueryDto,
  ): Promise<ManagedMemoryTemplateDto[]> {
    const { items = [] } = await this.memories.listTemplates({ active });
    return items.map(toManagedTemplateDto);
  }

  @Get(':templateId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetTemplateDocs()
  async get(
    @Param() { templateId }: MemoryTemplateParamDto,
  ): Promise<ManagedMemoryTemplateDto> {
    return toManagedTemplateDto(
      await this.memories.getTemplate({ templateId }),
    );
  }

  @Post()
  @ApiCreateTemplateDocs()
  async create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateMemoryTemplateBodyDto,
  ): Promise<ManagedMemoryTemplateDto> {
    return toManagedTemplateDto(
      await this.memories.createTemplate({
        actor: toVerifiedActor(user),
        code: body.code,
        name: body.name,
        textColor: body.textColor,
        backgroundColor: body.backgroundColor,
        previewAssetId: body.previewAssetId ?? undefined,
        slots: body.slots.map(toSlot),
        sortOrder: body.sortOrder,
      }),
    );
  }

  @Patch(':templateId')
  @ApiUpdateTemplateDocs()
  async update(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { templateId }: MemoryTemplateParamDto,
    @Body() body: UpdateMemoryTemplateBodyDto,
  ): Promise<ManagedMemoryTemplateDto> {
    return toManagedTemplateDto(
      await this.memories.updateTemplate({
        actor: toVerifiedActor(user),
        templateId,
        expectedUpdatedAt: body.expectedUpdatedAt,
        name: body.name,
        textColor: body.textColor,
        backgroundColor: body.backgroundColor,
        previewAssetId: body.previewAssetId === null ? '' : body.previewAssetId,
        slots: body.slots && { items: body.slots.map(toSlot) },
        sortOrder: body.sortOrder,
        active: body.active,
      }),
    );
  }
}
