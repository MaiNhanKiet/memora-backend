import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  BLANK_REASONS,
  type BlankVersionRequest,
  type Design,
} from '@app/contracts';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import { toDesign } from '../../shared/application/design-view';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { BLANK_DESIGNS, type BlankDesigns } from './blank-designs.port';
import { designRefused } from './blank-errors';

@Injectable()
export class SelectBlankVersionUseCase {
  constructor(
    @Inject(BLANK_DESIGNS) private readonly designs: BlankDesigns,
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
  ) {}

  async select(request: BlankVersionRequest): Promise<Design> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const { designId, glbAssetId } = request;
    const selected = isUUID(designId)
      ? await this.designs.selectVersion(
          customerId,
          designId.toLowerCase(),
          glbAssetId.toLowerCase(),
        )
      : 'MISSING';
    if (selected === 'NOT_A_VERSION') {
      throw new NotFoundException(BLANK_REASONS.VERSION_NOT_FOUND);
    }
    if (typeof selected === 'string') throw designRefused(selected);

    const catalog = await this.catalog.read(customerId, [selected]);
    const links = new AssetLinks();
    const shown = toDesign(selected, catalog, links);
    await this.catalog.attachUrls(links.all);
    return shown;
  }
}
