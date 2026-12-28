import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  CATALOG_REASONS,
  RENDER_COLOR_PATTERN,
  type CatalogGemstoneType,
  type CatalogGemstoneTypeCreateRequest,
  type CatalogGemstoneTypeUpdateRequest,
  type CatalogMaterial,
  type CatalogMaterialCreateRequest,
  type CatalogMaterialUpdateRequest,
  type CatalogRingSize,
} from '@app/contracts';
import { text, type JsonIssue } from '../../../shared/ring-configuration';
import { refuse } from '../../shared/application/catalog-errors';
import {
  codeText,
  nameText,
  readExpectedUpdatedAt,
  requireChange,
  requireUuid,
  requireValid,
} from '../../shared/application/catalog-input';
import {
  DICTIONARY_REPOSITORY,
  type DictionaryRepository,
} from './dictionary.repository';
import { readDisplayInfo } from './display-info';

const colorText = text(RENDER_COLOR_PATTERN, 7);

const MATERIAL_REASONS = {
  exists: CATALOG_REASONS.MATERIAL_CODE_EXISTS,
  notFound: CATALOG_REASONS.MATERIAL_NOT_FOUND,
  changed: CATALOG_REASONS.MATERIAL_CHANGED,
};
const TYPE_REASONS = {
  exists: CATALOG_REASONS.GEMSTONE_TYPE_EXISTS,
  notFound: CATALOG_REASONS.GEMSTONE_TYPE_NOT_FOUND,
  changed: CATALOG_REASONS.GEMSTONE_TYPE_CHANGED,
};

/** Materials, ring sizes and gemstone types. The Gateway checks `catalog.manage` for the writes. */
@Injectable()
export class DictionaryUseCases {
  constructor(
    @Inject(DICTIONARY_REPOSITORY)
    private readonly dictionaries: DictionaryRepository,
  ) {}

  async listMaterials(
    audience: 'PUBLIC' | 'ADMIN',
  ): Promise<{ data: CatalogMaterial[] }> {
    return { data: await this.dictionaries.listMaterials(audience) };
  }

  createMaterial(
    request: CatalogMaterialCreateRequest,
  ): Promise<CatalogMaterial> {
    requireUserActor(parseVerifiedActor(request.actor));
    const issues: JsonIssue[] = [];
    codeText(request.code, 'code', issues);
    nameText(request.name, 'name', issues);
    colorText(request.renderColorHex, 'renderColorHex', issues);
    const displayInfo = readDisplayInfo(
      'MATERIAL',
      request.displayInfoJson ?? '{}',
      issues,
    );
    requireValid(issues);
    return refuse(
      this.dictionaries.createMaterial({
        code: request.code,
        name: request.name.trim(),
        renderColorHex: request.renderColorHex.toUpperCase(),
        displayInfo,
      }),
      MATERIAL_REASONS,
    );
  }

  updateMaterial(
    request: CatalogMaterialUpdateRequest,
  ): Promise<CatalogMaterial> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { name, renderColorHex, displayInfoJson, isActive } = request;
    requireChange({ name, renderColorHex, displayInfoJson, isActive });
    const issues: JsonIssue[] = [];
    if (name !== undefined) nameText(name, 'name', issues);
    if (renderColorHex !== undefined) {
      colorText(renderColorHex, 'renderColorHex', issues);
    }
    const displayInfo =
      displayInfoJson === undefined
        ? undefined
        : readDisplayInfo('MATERIAL', displayInfoJson, issues);
    requireValid(issues);
    return refuse(
      this.dictionaries.updateMaterial(
        requireUuid(request.materialId, 'materialId'),
        readExpectedUpdatedAt(request.expectedUpdatedAt),
        {
          name: name?.trim(),
          renderColorHex: renderColorHex?.toUpperCase(),
          displayInfo,
          isActive,
        },
      ),
      MATERIAL_REASONS,
    );
  }

  async listRingSizes(): Promise<{ data: CatalogRingSize[] }> {
    return { data: await this.dictionaries.listRingSizes() };
  }

  async listGemstoneTypes(): Promise<{ data: CatalogGemstoneType[] }> {
    return { data: await this.dictionaries.listGemstoneTypes() };
  }

  createGemstoneType(
    request: CatalogGemstoneTypeCreateRequest,
  ): Promise<CatalogGemstoneType> {
    requireUserActor(parseVerifiedActor(request.actor));
    const issues: JsonIssue[] = [];
    codeText(request.code, 'code', issues);
    nameText(request.name, 'name', issues);
    const displayInfo = readDisplayInfo(
      'GEMSTONE_TYPE',
      request.displayInfoJson ?? '{}',
      issues,
    );
    requireValid(issues);
    return refuse(
      this.dictionaries.createGemstoneType({
        code: request.code,
        name: request.name.trim(),
        displayInfo,
      }),
      TYPE_REASONS,
    );
  }

  updateGemstoneType(
    request: CatalogGemstoneTypeUpdateRequest,
  ): Promise<CatalogGemstoneType> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { name, displayInfoJson, isActive } = request;
    requireChange({ name, displayInfoJson, isActive });
    const issues: JsonIssue[] = [];
    if (name !== undefined) nameText(name, 'name', issues);
    const displayInfo =
      displayInfoJson === undefined
        ? undefined
        : readDisplayInfo('GEMSTONE_TYPE', displayInfoJson, issues);
    requireValid(issues);
    return refuse(
      this.dictionaries.updateGemstoneType(
        request.code,
        readExpectedUpdatedAt(request.expectedUpdatedAt),
        { name: name?.trim(), displayInfo, isActive },
      ),
      TYPE_REASONS,
    );
  }
}
