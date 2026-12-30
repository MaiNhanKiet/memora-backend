import { toSafeInt64 } from '@app/common';
import type {
  Memory,
  MemoryContent,
  MemoryFile,
  MemorySlot,
  MemorySlotContent,
  MemoryTemplateLook,
  SharedMemory,
} from '@app/contracts';
import { toFileDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import type {
  MemoryCardDto,
  MemoryContentDto,
  MemoryFileDto,
  MemorySlotContentDto,
  MemorySlotDto,
  MemoryTemplateLookDto,
  SharedMemoryDto,
} from '../dto/memory-cards.response.dto';

export function toMemoryCardDto(memory: Memory): MemoryCardDto {
  const { ring, template } = memory;
  return {
    cardId: memory.memoryId,
    status: memory.status,
    ring: {
      ringItemId: ring.ringItemId,
      orderId: ring.orderId,
      orderCode: ring.orderCode,
      itemNo: ring.itemNo,
      templateName: ring.templateName,
      materialName: ring.materialName,
      ringSizeCode: ring.ringSizeCode,
      serialNo: ring.serialNo ?? null,
    },
    template: template ? toTemplateLookDto(template) : null,
    shared: memory.shared ?? false,
    canEdit: memory.canEdit ?? false,
    canShare: memory.canShare ?? false,
    activatedAt: memory.activatedAt ?? null,
    createdAt: memory.createdAt,
    updatedAt: memory.updatedAt,
  };
}

export function toMemoryContentDto(content: MemoryContent): MemoryContentDto {
  return {
    ...toSharedMemoryDto(content),
    status: content.status,
    revision: content.revision,
    newerTemplate: content.newerTemplate ?? false,
  };
}

export function toSharedMemoryDto(memory: SharedMemory): SharedMemoryDto {
  const { memoryId, template, slots = [], signature } = memory;
  return {
    cardId: memoryId,
    template: template ? toTemplateLookDto(template) : null,
    slots: slots.map(toSlotContentDto),
    signature: signature
      ? {
          type: signature.type,
          visible: signature.visible ?? false,
          file: signature.file ? toMemoryFileDto(signature.file) : null,
        }
      : null,
  };
}

export function toTemplateLookDto(
  look: MemoryTemplateLook,
): MemoryTemplateLookDto {
  return {
    templateId: look.templateId,
    code: look.code,
    name: look.name,
    textColor: look.textColor ?? null,
    backgroundColor: look.backgroundColor ?? null,
    preview: look.preview ? toFileDto(look.preview) : null,
  };
}

export function toSlotDto({ key, type, maxLength }: MemorySlot): MemorySlotDto {
  return { key, type, maxLength: maxLength ?? null };
}

function toSlotContentDto({
  slot,
  text,
  file,
}: MemorySlotContent): MemorySlotContentDto {
  return {
    ...toSlotDto(slot),
    text: text ?? null,
    file: file ? toMemoryFileDto(file) : null,
  };
}

function toMemoryFileDto(file: MemoryFile): MemoryFileDto {
  return {
    assetId: file.assetId,
    mimeType: file.mimeType,
    sizeBytes: toSafeInt64(file.sizeBytes),
    url: file.url ?? null,
    expiresAt: file.expiresAt ?? null,
  };
}
