import type { CatalogIssue } from '@app/contracts';
import type {
  AssetUse,
  CatalogAssets,
} from '../../shared/application/catalog-assets.port';

interface TemplateFiles {
  readonly glbAssetId?: string;
  readonly galleryAssetIds?: readonly string[];
}

export function templateFileUses(files: TemplateFiles): AssetUse[] {
  return [
    ...(files.glbAssetId === undefined
      ? []
      : [
          {
            assetId: files.glbAssetId,
            type: 'MODEL_3D' as const,
            field: 'glbAssetId',
          },
        ]),
    ...(files.galleryAssetIds ?? []).map((assetId, index) => ({
      assetId,
      type: 'IMAGE' as const,
      field: `galleryAssetIds[${index}]`,
    })),
  ];
}

/** What the files miss before the template can be published. */
export async function templateFileIssues(
  assets: CatalogAssets,
  files: TemplateFiles,
): Promise<CatalogIssue[]> {
  const unusable = await assets.findUnusable(templateFileUses(files));
  return unusable.map(({ type, field }) =>
    type === 'MODEL_3D'
      ? { code: 'GLB_MISSING', message: 'Chưa có tệp GLB dùng được', field }
      : {
          code: 'GALLERY_IMAGE_MISSING',
          message: `${field}: ảnh này không dùng được`,
          field,
        },
  );
}
