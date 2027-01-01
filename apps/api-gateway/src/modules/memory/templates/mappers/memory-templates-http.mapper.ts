import type {
  MemorySlot,
  MemoryTemplate,
  TemplateOption,
} from '@app/contracts';
import {
  toSlotDto,
  toTemplateLookDto,
} from '../../cards/mappers/memory-cards-http.mapper';
import type {
  ManagedMemoryTemplateDto,
  MemorySlotRuleBodyDto,
  MemoryTemplateOptionDto,
} from '../dto/memory-templates.dto';

export function toTemplateOptionDto({
  look,
  slots = [],
}: TemplateOption): MemoryTemplateOptionDto {
  return { ...toTemplateLookDto(look), slots: slots.map(toSlotDto) };
}

export function toManagedTemplateDto(
  template: MemoryTemplate,
): ManagedMemoryTemplateDto {
  return {
    ...toTemplateOptionDto({ look: template, slots: template.slots }),
    sortOrder: template.sortOrder ?? 0,
    active: template.active ?? false,
    usageCount: template.usageCount ?? 0,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

export function toSlot({
  key,
  type,
  maxLength,
}: MemorySlotRuleBodyDto): MemorySlot {
  return { key, type, maxLength: maxLength ?? undefined };
}
