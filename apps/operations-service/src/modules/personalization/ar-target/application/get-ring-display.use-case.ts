import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  GetRingDisplayRequest,
  RingDisplay,
  RingDisplayEngraving,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContextPort,
} from '../../shared/order-context/order-personalization-context.port';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRepository,
} from '../../placement/application/placement.repository';
import {
  SIGNATURE_ARTWORK_READER,
  signatureArtworkKindOf,
  type SignatureArtworkReader,
} from './signature-artwork.port';

export const RING_DISPLAY_URL_SECONDS = 300;

export const RingDisplayReason = {
  INVALID_RING_ITEM: 'INVALID_RING_ITEM',
  RING_DISPLAY_NOT_FOUND: 'RING_DISPLAY_NOT_FOUND',
} as const;

/**
 * AR scan 3D (2026-12-11, Kiệt). Internal (Experience, after a ring was recognised). The
 * production-locked design of one ring: template and configuration from Commerce, the engraving
 * placement and a 300 s signed URL of the processed SVG (never the raw fingerprint or audio).
 * The engraving part is left out, not failed, when it cannot be read or signed now.
 */
@Injectable()
export class GetRingDisplayUseCase {
  private readonly logger = new Logger(GetRingDisplayUseCase.name);

  constructor(
    @Inject(SIGNATURE_ARTWORK_READER)
    private readonly locks: SignatureArtworkReader,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly personalization: OrderPersonalizationContextPort,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly placements: PlacementRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async execute(request: GetRingDisplayRequest): Promise<RingDisplay> {
    if (!isUUID(request.ringItemId))
      throw new BadRequestException(RingDisplayReason.INVALID_RING_ITEM);
    const ringItemId = request.ringItemId.toLowerCase();
    const locked = await this.locks.lockedVersion(ringItemId);
    if (!locked)
      throw new NotFoundException(RingDisplayReason.RING_DISPLAY_NOT_FOUND);
    const context = await this.orders.getProductionContext(locked.orderId);
    const ring = context.items.find(
      (item) =>
        item.ringItemId === ringItemId &&
        item.ringItemVersionId === locked.ringItemVersionId,
    );
    if (!ring)
      throw new NotFoundException(RingDisplayReason.RING_DISPLAY_NOT_FOUND);
    const [templateCode, engraving] = await Promise.all([
      this.templateCode(locked.orderId, ringItemId),
      this.engraving(locked.ringItemVersionId),
    ]);
    return {
      ringItemId,
      ringItemVersionId: ring.ringItemVersionId,
      ringTemplateId: ring.ringTemplateId,
      templateVariantId: ring.templateVariantId,
      ...(templateCode ? { templateCode } : {}),
      ...(ring.templateName ? { templateName: ring.templateName } : {}),
      ...(ring.templateImageUrl
        ? { templateImageUrl: ring.templateImageUrl }
        : {}),
      ...(ring.materialId ? { materialId: ring.materialId } : {}),
      ...(ring.materialName ? { materialName: ring.materialName } : {}),
      standardSize: ring.standardSize,
      targetSize: ring.targetSize,
      gemstones: (ring.gemstones ?? []).map(
        ({ gemstoneOptionId, quantity }) => ({ gemstoneOptionId, quantity }),
      ),
      personalizationPackage: ring.personalizationPackage ?? 'NONE',
      ...(engraving ? { engraving } : {}),
    };
  }

  private async templateCode(orderId: string, ringItemId: string) {
    try {
      const order =
        await this.personalization.getOrderPersonalizationContext(orderId);
      return order?.ringItems.find((item) => item.ringItemId === ringItemId)
        ?.template?.templateCode;
    } catch {
      return undefined;
    }
  }

  private async engraving(
    ringItemVersionId: string,
  ): Promise<RingDisplayEngraving | undefined> {
    try {
      const placement = await this.placements.findPlacement(ringItemVersionId);
      const kind =
        placement && signatureArtworkKindOf(placement.vectorAssetKey);
      if (!placement || !kind) return undefined;
      if (!(await this.storage.objectExists(placement.vectorAssetKey)))
        return undefined;
      const signed = await this.storage.presignGet(placement.vectorAssetKey, {
        expiresInSeconds: RING_DISPLAY_URL_SECONDS,
        contentType: 'image/svg+xml',
      });
      return {
        kind,
        svgUrl: signed.url,
        expiresAt: signed.expiresAt.toISOString(),
        surfaceId: placement.surfaceId,
        surfaceType: placement.surfaceType,
        ...(placement.centerUMm === undefined
          ? {}
          : { centerUMm: placement.centerUMm }),
        ...(placement.centerAngleDeg === undefined
          ? {}
          : { centerAngleDeg: placement.centerAngleDeg }),
        centerVMm: placement.centerVMm,
        widthMm: placement.widthMm,
        heightMm: placement.heightMm,
        rotationDeg: placement.rotationDeg,
        mappingVersion: placement.mappingVersion,
        ...(placement.waveStyle ? { waveStyle: placement.waveStyle } : {}),
      };
    } catch (error: unknown) {
      this.logger.warn(
        `Ring display engraving left out: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return undefined;
    }
  }
}
