import type {
  CatalogGemstoneType,
  CatalogMaterial,
  CatalogRingSize,
} from '@app/contracts';

export const DICTIONARY_REPOSITORY = Symbol('DICTIONARY_REPOSITORY');

export interface MaterialValues {
  readonly name: string;
  readonly renderColorHex: string;
  readonly displayInfo: Record<string, unknown>;
}

export interface GemstoneTypeValues {
  readonly name: string;
  readonly displayInfo: Record<string, unknown>;
}

type Changes<T> = { readonly [K in keyof T]: T[K] | undefined } & {
  readonly isActive: boolean | undefined;
};

/**
 * Lists for a customer hold only active rows. Writes throw the errors of `catalog-errors.ts`;
 * an update with `expected` changes the row only while it still has that `updated_at`.
 */
export interface DictionaryRepository {
  listMaterials(audience: 'PUBLIC' | 'ADMIN'): Promise<CatalogMaterial[]>;
  createMaterial(
    values: MaterialValues & { readonly code: string },
  ): Promise<CatalogMaterial>;
  updateMaterial(
    id: string,
    expected: Date | undefined,
    changes: Changes<MaterialValues>,
  ): Promise<CatalogMaterial>;
  listRingSizes(): Promise<CatalogRingSize[]>;
  listGemstoneTypes(): Promise<CatalogGemstoneType[]>;
  createGemstoneType(
    values: GemstoneTypeValues & { readonly code: string },
  ): Promise<CatalogGemstoneType>;
  updateGemstoneType(
    code: string,
    expected: Date | undefined,
    changes: Changes<GemstoneTypeValues>,
  ): Promise<CatalogGemstoneType>;
}
