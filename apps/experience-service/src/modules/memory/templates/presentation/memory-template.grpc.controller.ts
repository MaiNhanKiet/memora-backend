import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  MEMORY_TEMPLATE_SERVICE_NAME,
  type MemoryTemplate,
  type MemoryTemplateCreateRequest,
  type MemoryTemplateListRequest,
  type MemoryTemplateListResponse,
  type MemoryTemplateRequest,
  type MemoryTemplateUpdateRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { MemoryTemplatesUseCases } from '../application/memory-templates.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class MemoryTemplateGrpcController {
  constructor(private readonly templates: MemoryTemplatesUseCases) {}

  @GrpcMethod(MEMORY_TEMPLATE_SERVICE_NAME, 'ListTemplates')
  listTemplates(
    request: MemoryTemplateListRequest,
  ): Promise<MemoryTemplateListResponse> {
    return this.templates.list(request);
  }

  @GrpcMethod(MEMORY_TEMPLATE_SERVICE_NAME, 'GetTemplate')
  getTemplate(request: MemoryTemplateRequest): Promise<MemoryTemplate> {
    return this.templates.get(request);
  }

  @GrpcMethod(MEMORY_TEMPLATE_SERVICE_NAME, 'CreateTemplate')
  createTemplate(
    request: MemoryTemplateCreateRequest,
  ): Promise<MemoryTemplate> {
    return this.templates.create(request);
  }

  @GrpcMethod(MEMORY_TEMPLATE_SERVICE_NAME, 'UpdateTemplate')
  updateTemplate(
    request: MemoryTemplateUpdateRequest,
  ): Promise<MemoryTemplate> {
    return this.templates.update(request);
  }
}
