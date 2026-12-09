import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '@app/auth';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import {
  ApiCreateMemoryTemplateDocs,
  ApiDeleteMemoryTemplateDocs,
  ApiGetAdminMemoryTemplateDocs,
  ApiInitiateTemplateMediaUploadDocs,
  ApiListAdminMemoryTemplatesDocs,
  ApiUpdateMemoryTemplateDocs,
} from '../docs/memory-templates.swagger';
import {
  CreateMemoryTemplateBodyDto,
  InitiateTemplateMediaUploadBodyDto,
  ListAdminMemoryTemplatesQueryDto,
  UpdateMemoryTemplateBodyDto,
} from '../dto/memory-template.dto';
import {
  toCreateMemoryTemplateGrpcRequest,
  toUpdateMemoryTemplateGrpcRequest,
} from '../mappers/memory-template-http.mapper';

/** MT-01 to MT-06: the Admin catalog of Digital Memory templates. */
@ApiTags('Memory Templates Admin')
@Controller('admin/memory/templates')
export class AdminMemoryTemplatesController {
  constructor(private readonly memoryClient: MemoryGrpcClient) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MEMORY_TEMPLATE_MANAGE)
  @ApiListAdminMemoryTemplatesDocs()
  async listTemplates(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListAdminMemoryTemplatesQueryDto,
  ) {
    const res = await this.memoryClient.listMemoryTemplates({
      actor: toVerifiedActor(principal),
      status: query.status,
    });
    return res.items ?? [];
  }

  @Post('media/initiate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.MEMORY_TEMPLATE_MANAGE)
  @ApiInitiateTemplateMediaUploadDocs()
  initiateMediaUpload(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: InitiateTemplateMediaUploadBodyDto,
  ) {
    return this.memoryClient.initiateTemplateMediaUpload({
      actor: toVerifiedActor(principal),
      fileName: body.fileName,
      contentType: body.contentType,
      fileSize: body.fileSize,
    });
  }

  @Get(':templateId')
  @RequirePermissions(PERMISSIONS.MEMORY_TEMPLATE_MANAGE)
  @ApiGetAdminMemoryTemplateDocs()
  getTemplate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.memoryClient.getMemoryTemplate({
      actor: toVerifiedActor(principal),
      templateId,
    });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions(PERMISSIONS.MEMORY_TEMPLATE_MANAGE)
  @ApiCreateMemoryTemplateDocs()
  createTemplate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() body: CreateMemoryTemplateBodyDto,
  ) {
    return this.memoryClient.createMemoryTemplate(
      toCreateMemoryTemplateGrpcRequest(toVerifiedActor(principal), body),
    );
  }

  @Patch(':templateId')
  @RequirePermissions(PERMISSIONS.MEMORY_TEMPLATE_MANAGE)
  @ApiUpdateMemoryTemplateDocs()
  updateTemplate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Body() body: UpdateMemoryTemplateBodyDto,
  ) {
    return this.memoryClient.updateMemoryTemplate(
      toUpdateMemoryTemplateGrpcRequest(
        toVerifiedActor(principal),
        templateId,
        body,
      ),
    );
  }

  @Delete(':templateId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.MEMORY_TEMPLATE_MANAGE)
  @ApiDeleteMemoryTemplateDocs()
  deleteTemplate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ) {
    return this.memoryClient.deleteMemoryTemplate({
      actor: toVerifiedActor(principal),
      templateId,
    });
  }
}
