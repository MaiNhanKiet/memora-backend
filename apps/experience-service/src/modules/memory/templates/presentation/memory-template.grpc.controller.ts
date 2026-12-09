import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  MEMORY_SERVICE_NAME,
  type CreateMemoryTemplateRequest,
  type DeleteMemoryTemplateRequest,
  type DeleteMemoryTemplateResponse,
  type GetMemoryTemplateRequest,
  type InitiateMediaUploadResponse,
  type InitiateTemplateMediaUploadRequest,
  type ListActiveTemplatesRequest,
  type ListActiveTemplatesResponse,
  type ListMemoryTemplatesRequest,
  type ListMemoryTemplatesResponse,
  type MemoryServiceHandler,
  type MemoryTemplateItem,
  type UpdateMemoryTemplateRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import {
  ListActiveTemplatesUseCase,
  MemoryTemplateAdminUseCases,
} from '../application/memory-template-admin.use-cases';

/**
 * Thin gRPC adapter. The Gateway checks MEMORY_TEMPLATE_MANAGE (admin RPCs) or
 * MEMORY_MANAGE_OWN (ListActiveTemplates); the use cases parse the actor.
 */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class MemoryTemplateGrpcController implements Pick<
  MemoryServiceHandler,
  | 'listMemoryTemplates'
  | 'getMemoryTemplate'
  | 'createMemoryTemplate'
  | 'updateMemoryTemplate'
  | 'deleteMemoryTemplate'
  | 'initiateTemplateMediaUpload'
  | 'listActiveTemplates'
> {
  constructor(
    private readonly admin: MemoryTemplateAdminUseCases,
    private readonly listActive: ListActiveTemplatesUseCase,
  ) {}

  @GrpcMethod(MEMORY_SERVICE_NAME, 'ListMemoryTemplates')
  listMemoryTemplates(
    request: ListMemoryTemplatesRequest,
  ): Promise<ListMemoryTemplatesResponse> {
    return this.admin.list(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'GetMemoryTemplate')
  getMemoryTemplate(
    request: GetMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    return this.admin.get(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'CreateMemoryTemplate')
  createMemoryTemplate(
    request: CreateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    return this.admin.create(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'UpdateMemoryTemplate')
  updateMemoryTemplate(
    request: UpdateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    return this.admin.update(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'DeleteMemoryTemplate')
  deleteMemoryTemplate(
    request: DeleteMemoryTemplateRequest,
  ): Promise<DeleteMemoryTemplateResponse> {
    return this.admin.delete(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'InitiateTemplateMediaUpload')
  initiateTemplateMediaUpload(
    request: InitiateTemplateMediaUploadRequest,
  ): Promise<InitiateMediaUploadResponse> {
    return this.admin.initiateMediaUpload(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'ListActiveTemplates')
  listActiveTemplates(
    request: ListActiveTemplatesRequest,
  ): Promise<ListActiveTemplatesResponse> {
    return this.listActive.execute(request);
  }
}
