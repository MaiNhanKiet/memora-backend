import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  computeTotalPages,
  getPaginationOffset,
  ReasonedException,
  type ErrorReason,
} from '@app/common';
import {
  DESIGN_LIMITS,
  DESIGN_REASONS,
  DESIGN_STATUSES,
  DESIGN_TYPES,
  type Design,
  type DesignCreateRequest,
  type DesignListRequest,
  type DesignRequest,
  type DesignUpdateRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import { reviewDesign } from '../../shared/domain/review-design';
import {
  changesRing,
  customOnlyParts,
  editDesign,
  NEW_DESIGN,
  type DesignContent,
  type RingDesign,
} from '../../shared/domain/ring-design';
import { readDesignFields, requireComplete } from './design-input';
import { toDesign } from '../../shared/application/design-view';
import {
  DESIGN_REPOSITORY,
  type DeleteRefusal,
  type DesignRepository,
} from './design.repository';
import {
  STUDIO_CATALOG,
  type ShownCatalog,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';

@Injectable()
export class DesignUseCases {
  constructor(
    @Inject(DESIGN_REPOSITORY) private readonly designs: DesignRepository,
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    private readonly files: AssetFiles,
  ) {}

  async list(request: DesignListRequest): Promise<PaginatedGrpcResult<Design>> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const { page, limit } = request.pagination;
    const { items, total } = await this.designs.list(customerId, {
      status: optionOf(DESIGN_STATUSES, request.status),
      designType: optionOf(DESIGN_TYPES, request.designType),
      ...getPaginationOffset(page, limit),
    });
    return {
      data: await this.show(customerId, items),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  async get({ actor, designId }: DesignRequest): Promise<Design> {
    const { customerId } = requireSignedInCustomer(actor);
    const design = await this.requireDesign(customerId, designId);
    return this.showOne(customerId, design);
  }

  async create({ actor, fields }: DesignCreateRequest): Promise<Design> {
    const { customerId } = requireSignedInCustomer(actor);
    const design = editDesign(NEW_DESIGN, readDesignFields(fields));
    requireComplete(design);
    const catalog = await this.checkRing(customerId, design);
    const saved = await this.designs.insert(
      customerId,
      design,
      DESIGN_LIMITS.DRAFTS,
    );
    if (!saved) throw new ConflictException(DESIGN_REASONS.LIMIT_REACHED);
    return this.showOne(customerId, saved, catalog);
  }

  async update(request: DesignUpdateRequest): Promise<Design> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const edit = readDesignFields(request.fields);
    if (Object.values(edit).every((value) => value === undefined)) {
      throw new BadRequestException(DESIGN_REASONS.NOTHING_TO_CHANGE);
    }
    const current = await this.requireDesign(customerId, request.designId);
    requireEditable(current, request.expectedUpdatedAt);
    if (current.designType === 'CUSTOM' && edit.designType === 'PRESET') {
      throw new PreconditionFailedException(DESIGN_REASONS.STAYS_CUSTOM);
    }

    const next = { ...editDesign(current, edit), updatedAt: new Date() };
    requireComplete(next);
    if (!changesRing(edit)) return this.save(customerId, next, current);
    const catalog = await this.checkRing(customerId, next);
    // The price of a Custom ring was for the ring as it was: it leaves the cart.
    const status = next.designType === 'CUSTOM' ? 'DRAFT' : current.status;
    return this.save(customerId, { ...next, status }, current, catalog);
  }

  async delete({ actor, designId }: DesignRequest): Promise<void> {
    const { customerId } = requireSignedInCustomer(actor);
    const deleted = isUUID(designId)
      ? await this.designs.delete(customerId, designId.toLowerCase())
      : 'MISSING';
    if (typeof deleted === 'string') throw deleteRefused(deleted);
    // Not awaited: the design is gone whatever the storage answers.
    void this.files.discard(deleted.modelIds);
  }

  private async requireDesign(
    customerId: string,
    designId: string,
  ): Promise<RingDesign> {
    const design = isUUID(designId)
      ? await this.designs.find(customerId, designId.toLowerCase())
      : undefined;
    if (!design) throw new NotFoundException(DESIGN_REASONS.NOT_FOUND);
    return design;
  }

  private async save(
    customerId: string,
    design: RingDesign,
    { updatedAt }: RingDesign,
    catalog?: ShownCatalog,
  ): Promise<Design> {
    if (!(await this.designs.replace(customerId, design, updatedAt))) {
      throw new ConflictException(DESIGN_REASONS.CHANGED);
    }
    return this.showOne(customerId, design, catalog);
  }

  /** Refuses what can never be right, and gives back the catalog for the answer. */
  private async checkRing(
    customerId: string,
    design: DesignContent,
  ): Promise<ShownCatalog> {
    const catalog = await this.catalog.read(customerId, [design]);
    if (design.designType === 'PRESET') requirePreset(design, catalog);
    const { refused } = reviewDesign(design, catalog);
    if (refused.length > 0) {
      throw refusal(DESIGN_REASONS.NOT_ALLOWED, refused);
    }
    return catalog;
  }

  private async showOne(
    customerId: string,
    design: RingDesign,
    catalog?: ShownCatalog,
  ): Promise<Design> {
    const [shown] = await this.show(customerId, [design], catalog);
    return shown;
  }

  private async show(
    customerId: string,
    designs: readonly RingDesign[],
    known?: ShownCatalog,
  ): Promise<Design[]> {
    const catalog = known ?? (await this.catalog.read(customerId, designs));
    const links = new AssetLinks();
    const shown = designs.map((design) => toDesign(design, catalog, links));
    await this.catalog.attachUrls(links.all);
    return shown;
  }
}

function requirePreset(design: DesignContent, catalog: ShownCatalog): void {
  const reasons = customOnlyParts(design);
  const { ringVariantId = '' } = design;
  if (catalog.variants.get(ringVariantId)?.usage === 'CUSTOM') {
    reasons.push({
      code: 'VARIANT_CUSTOM_ONLY',
      message: 'Phôi trơn này chỉ dùng để đặt thiết kế riêng',
      field: 'ringVariantId',
    });
  }
  if (reasons.length > 0) throw refusal(DESIGN_REASONS.NEEDS_CUSTOM, reasons);
}

function requireEditable(
  design: RingDesign,
  expectedUpdatedAt: string | undefined,
): void {
  if (design.status === 'ORDERED') {
    throw new ConflictException(DESIGN_REASONS.ORDERED);
  }
  if (!expectedUpdatedAt) return;
  if (!isISO8601(expectedUpdatedAt, { strict: true })) {
    throw new BadRequestException('Invalid expected updated at');
  }
  if (new Date(expectedUpdatedAt).getTime() !== design.updatedAt.getTime()) {
    throw new ConflictException(DESIGN_REASONS.CHANGED);
  }
}

function refusal(
  code: string,
  reasons: readonly ErrorReason[],
): ReasonedException {
  return new ReasonedException(HttpStatus.PRECONDITION_FAILED, code, reasons);
}

function deleteRefused(refusal: DeleteRefusal): Error {
  switch (refusal) {
    case 'MISSING':
      return new NotFoundException(DESIGN_REASONS.NOT_FOUND);
    case 'IN_CART':
      return new ConflictException(DESIGN_REASONS.IN_CART);
    case 'ORDERED':
      return new ConflictException(DESIGN_REASONS.ORDERED);
    case 'QUOTED':
      return new ConflictException(DESIGN_REASONS.HAS_QUOTE_REQUEST);
  }
}

function optionOf<T extends string>(
  options: readonly T[],
  value: string | undefined,
): T | undefined {
  if (!value) return undefined;
  const option = options.find((item) => item === value);
  if (!option) throw new BadRequestException('Invalid filter');
  return option;
}
