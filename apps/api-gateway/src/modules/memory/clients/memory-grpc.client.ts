import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  AR_SCAN_UNAVAILABLE,
  ASSET_REASONS,
  EXPERIENCE_PACKAGE,
  MEMORY_REASONS,
  MEMORY_SERVICE_NAME,
  MEMORY_TEMPLATE_SERVICE_NAME,
  SHARED_MEMORY_SERVICE_NAME,
  type ActiveTemplatesRequest,
  type ActiveTemplatesResponse,
  type Memory,
  type MemoryContent,
  type MemoryContentSaveRequest,
  type MemoryListRequest,
  type MemoryListResponse,
  type MemoryPinRequest,
  type MemoryRequest,
  type MemoryServiceClient,
  type MemorySignatureRequest,
  type MemoryTemplate,
  type MemoryTemplateChoiceRequest,
  type MemoryTemplateCreateRequest,
  type MemoryTemplateListRequest,
  type MemoryTemplateListResponse,
  type MemoryTemplateRequest,
  type MemoryTemplateServiceClient,
  type MemoryTemplateUpdateRequest,
  type MemoryUnlockRequest,
  type MemoryUnlockResponse,
  type RingScanRequest,
  type RingScanResponse,
  type ScannedMemoryRequest,
  type ScannedMemoryUnlockRequest,
  type SharedMemory,
  type SharedMemoryRequest,
  type SharedMemoryServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const MEMORY_GRPC_CLIENT = 'MEMORY_GRPC_CLIENT';

/** Commerce is asked whose ring it is, and the storage whether the files are there. */
const SAVE_TIMEOUT_MS = 15_000;
/** A frame goes on to Commerce and to the worker. */
const SCAN_TIMEOUT_MS = 15_000;

export function memoryGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: MEMORY_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/memory.proto',
    optional: true,
  });
}

@Injectable()
export class MemoryGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private memories!: MemoryServiceClient;
  private shared!: SharedMemoryServiceClient;
  private templates!: MemoryTemplateServiceClient;

  constructor(
    @Inject(MEMORY_GRPC_CLIENT) private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        MEMORY_REASONS.SHARE_UNAVAILABLE,
        AR_SCAN_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.memories = this.grpcClient.getService(MEMORY_SERVICE_NAME);
    this.shared = this.grpcClient.getService(SHARED_MEMORY_SERVICE_NAME);
    this.templates = this.grpcClient.getService(MEMORY_TEMPLATE_SERVICE_NAME);
  }

  list(request: MemoryListRequest): Promise<MemoryListResponse> {
    return this.unary((metadata) =>
      this.memories.listMemories(request, metadata),
    );
  }

  get(request: MemoryRequest): Promise<Memory> {
    return this.unary((metadata) => this.memories.getMemory(request, metadata));
  }

  content(request: MemoryRequest): Promise<MemoryContent> {
    return this.unary((metadata) =>
      this.memories.getMemoryContent(request, metadata),
    );
  }

  saveContent(request: MemoryContentSaveRequest): Promise<MemoryContent> {
    return this.unary(
      (metadata) => this.memories.saveMemoryContent(request, metadata),
      SAVE_TIMEOUT_MS,
    );
  }

  chooseTemplate(request: MemoryTemplateChoiceRequest): Promise<MemoryContent> {
    return this.unary(
      (metadata) => this.memories.chooseMemoryTemplate(request, metadata),
      SAVE_TIMEOUT_MS,
    );
  }

  setSignature(request: MemorySignatureRequest): Promise<MemoryContent> {
    return this.unary((metadata) =>
      this.memories.setMemorySignature(request, metadata),
    );
  }

  setPin(request: MemoryPinRequest): Promise<Memory> {
    return this.unary((metadata) =>
      this.memories.setMemoryPin(request, metadata),
    );
  }

  removePin(request: MemoryRequest): Promise<Memory> {
    return this.unary((metadata) =>
      this.memories.removeMemoryPin(request, metadata),
    );
  }

  activeTemplates(
    request: ActiveTemplatesRequest,
  ): Promise<ActiveTemplatesResponse> {
    return this.unary((metadata) =>
      this.memories.listActiveTemplates(request, metadata),
    );
  }

  unlock(request: MemoryUnlockRequest): Promise<MemoryUnlockResponse> {
    return this.unary((metadata) =>
      this.shared.unlockMemory(request, metadata),
    );
  }

  getShared(request: SharedMemoryRequest): Promise<SharedMemory> {
    return this.unary((metadata) =>
      this.shared.getSharedMemory(request, metadata),
    );
  }

  scan(request: RingScanRequest): Promise<RingScanResponse> {
    return this.unary(
      (metadata) => this.shared.scanRing(request, metadata),
      SCAN_TIMEOUT_MS,
    );
  }

  unlockScanned(
    request: ScannedMemoryUnlockRequest,
  ): Promise<MemoryUnlockResponse> {
    return this.unary((metadata) =>
      this.shared.unlockScannedMemory(request, metadata),
    );
  }

  getScanned(request: ScannedMemoryRequest): Promise<SharedMemory> {
    return this.unary((metadata) =>
      this.shared.getScannedMemory(request, metadata),
    );
  }

  listTemplates(
    request: MemoryTemplateListRequest,
  ): Promise<MemoryTemplateListResponse> {
    return this.unary((metadata) =>
      this.templates.listTemplates(request, metadata),
    );
  }

  getTemplate(request: MemoryTemplateRequest): Promise<MemoryTemplate> {
    return this.unary((metadata) =>
      this.templates.getTemplate(request, metadata),
    );
  }

  createTemplate(
    request: MemoryTemplateCreateRequest,
  ): Promise<MemoryTemplate> {
    return this.unary((metadata) =>
      this.templates.createTemplate(request, metadata),
    );
  }

  updateTemplate(
    request: MemoryTemplateUpdateRequest,
  ): Promise<MemoryTemplate> {
    return this.unary((metadata) =>
      this.templates.updateTemplate(request, metadata),
    );
  }
}
