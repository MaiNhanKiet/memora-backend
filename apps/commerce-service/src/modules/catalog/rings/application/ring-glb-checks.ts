import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import { CATALOG_REASONS } from '@app/contracts';
import {
  specNodes,
  type GeometrySpec,
  type JsonIssue,
} from '../../../shared/ring-configuration';
import {
  CATALOG_ASSETS,
  requireUsable,
  type AssetUse,
  type CatalogAssets,
} from '../../shared/application/catalog-assets.port';
import { glbMismatches } from '../domain/glb-match';

export interface RingFiles {
  /** Its own file; `null`: the one of the template. */
  readonly glbAssetId: string | null;
  readonly geometrySpec: GeometrySpec;
  /** Prefix of the paths in the request body, for example `variants[2].`. */
  readonly at: string;
}

/** Compares geometries with the nodes of their GLB files. Remote: never inside a transaction. */
@Injectable()
export class RingGlbChecks {
  constructor(@Inject(CATALOG_ASSETS) private readonly assets: CatalogAssets) {}

  /** Refuses files that cannot be used, then nodes that do not match. */
  async requireMatch(
    rings: readonly RingFiles[],
    templateGlbId: string,
  ): Promise<void> {
    const uses: AssetUse[] = rings.flatMap(
      ({ glbAssetId, geometrySpec, at }) => [
        ...(glbAssetId === null
          ? []
          : [
              {
                assetId: glbAssetId,
                type: 'MODEL_3D' as const,
                field: `${at}glbAssetId`,
              },
            ]),
        ...specNodes(geometrySpec, `${at}geometrySpec`).flatMap(
          ({ file, path }) =>
            file === undefined
              ? []
              : [
                  {
                    assetId: file,
                    type: 'MODEL_3D' as const,
                    field: path.replace(/node$/, 'glb_asset_id'),
                  },
                ],
        ),
      ],
    );
    if (uses.length > 0) await requireUsable(this.assets, uses);

    const glbs = await this.assets.readGlbs([
      ...rings.map(({ glbAssetId }) => glbAssetId ?? templateGlbId),
      ...uses.map(({ assetId }) => assetId),
    ]);
    const issues = rings.flatMap(({ glbAssetId, geometrySpec, at }) =>
      glbMismatches(
        geometrySpec,
        `${at}geometrySpec`,
        glbs.get(glbAssetId ?? templateGlbId),
        glbs,
      ),
    );
    if (issues.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        CATALOG_REASONS.GLB_MISMATCH,
        issues,
      );
    }
  }

  /** What a new file of the template breaks in the geometries that inherit it. */
  async mismatchesWith(
    templateGlbId: string,
    rings: readonly { sku: string; geometrySpec: GeometrySpec }[],
  ): Promise<JsonIssue[]> {
    if (rings.length === 0) return [];
    const glb = (await this.assets.readGlbs([templateGlbId])).get(
      templateGlbId,
    );
    return rings.flatMap(({ sku, geometrySpec }) =>
      glbMismatches(geometrySpec, sku, glb),
    );
  }
}
