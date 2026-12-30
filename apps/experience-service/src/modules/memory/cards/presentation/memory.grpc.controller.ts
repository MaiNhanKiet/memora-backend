import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  MEMORY_SERVICE_NAME,
  type ActiveTemplatesRequest,
  type ActiveTemplatesResponse,
  type Memory,
  type MemoryContent,
  type MemoryContentSaveRequest,
  type MemoryListRequest,
  type MemoryListResponse,
  type MemoryPinRequest,
  type MemoryRequest,
  type MemorySignatureRequest,
  type MemoryTemplateChoiceRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { ListActiveTemplatesUseCase } from '../application/list-active-templates.use-case';
import { MemoryCardsUseCases } from '../application/memory-cards.use-cases';
import { MemoryContentUseCases } from '../application/memory-content.use-cases';

@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class MemoryGrpcController {
  constructor(
    private readonly cards: MemoryCardsUseCases,
    private readonly content: MemoryContentUseCases,
    private readonly activeTemplates: ListActiveTemplatesUseCase,
  ) {}

  @GrpcMethod(MEMORY_SERVICE_NAME, 'ListMemories')
  listMemories(request: MemoryListRequest): Promise<MemoryListResponse> {
    return this.cards.list(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'GetMemory')
  getMemory(request: MemoryRequest): Promise<Memory> {
    return this.cards.get(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'GetMemoryContent')
  getMemoryContent(request: MemoryRequest): Promise<MemoryContent> {
    return this.content.get(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'SaveMemoryContent')
  saveMemoryContent(request: MemoryContentSaveRequest): Promise<MemoryContent> {
    return this.content.save(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'ChooseMemoryTemplate')
  chooseMemoryTemplate(
    request: MemoryTemplateChoiceRequest,
  ): Promise<MemoryContent> {
    return this.content.chooseTemplate(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'SetMemorySignature')
  setMemorySignature(request: MemorySignatureRequest): Promise<MemoryContent> {
    return this.content.setSignature(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'SetMemoryPin')
  setMemoryPin(request: MemoryPinRequest): Promise<Memory> {
    return this.cards.setPin(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'RemoveMemoryPin')
  removeMemoryPin(request: MemoryRequest): Promise<Memory> {
    return this.cards.removePin(request);
  }

  @GrpcMethod(MEMORY_SERVICE_NAME, 'ListActiveTemplates')
  listActiveTemplates(
    request: ActiveTemplatesRequest,
  ): Promise<ActiveTemplatesResponse> {
    return this.activeTemplates.run(request);
  }
}
