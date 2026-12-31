import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor } from '@app/common';
import {
  ENGRAVING_REASONS,
  ORDER_REASONS,
  type RingEngravingConfirmRequest,
  type RingEngravingRetakeRequest,
  type RingEngravings,
  type RingEngravingSourceRequest,
  type RingEngravingsRequest,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import { refusal } from '../../shared/application/engraving-errors';
import { EngravingNotices } from '../../shared/application/engraving-notices';
import { PrintArtworks } from '../../shared/application/print-artworks';
import {
  PRINT_FILES,
  type PrintFiles,
} from '../../shared/application/print-files.port';
import { engravingTokenOf, nextStepOf } from '../domain/ring-engraving';
import {
  RING_ENGRAVINGS,
  type CustomerRing,
  type RingEngravingRepository,
} from './ring-engravings.port';

/** The customer looks at the engravings of an ordered ring, and confirms them once. */
@Injectable()
export class RingEngravingUseCases {
  constructor(
    @Inject(RING_ENGRAVINGS)
    private readonly engravings: RingEngravingRepository,
    @Inject(PRINT_FILES) private readonly files: PrintFiles,
    private readonly artworks: PrintArtworks,
    private readonly links: AssetFiles,
    private readonly notices: EngravingNotices,
    private readonly settings: PlatformSettings,
  ) {}

  async get(request: RingEngravingsRequest): Promise<RingEngravings> {
    // A guest may look too: their rings have no engraving (ORD-18).
    const actor = parseVerifiedActor(request.actor);
    const customerId =
      actor.kind === 'GUEST_SESSION' ? undefined : actor.customerIdentityId;
    if (!customerId) throw new ForbiddenException(ORDER_REASONS.CUSTOMER_ONLY);
    return this.show(requireRing(request, customerId));
  }

  /** The print is drawn at once with the frame and size that the deposit has locked. */
  async useSource(
    request: RingEngravingSourceRequest,
  ): Promise<RingEngravings> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const ring = requireRing(request, customerId);
    const { orderId, ringItemId } = ring;
    const place = { ringItemId, zoneCode: request.zoneCode };
    const print = await this.engravings.requirePrint(
      orderId,
      customerId,
      place,
    );
    const sourceId = request.sourceId.toLowerCase();
    const source = isUUID(sourceId)
      ? await this.engravings.findPrint(customerId, sourceId)
      : undefined;
    if (!source) throw refusal(ENGRAVING_REASONS.SOURCE_NOT_FOUND);
    if (!source.cleanedAssetId) {
      throw refusal(ENGRAVING_REASONS.SOURCE_NOT_READY);
    }
    const isUsed =
      print.status === 'WAITING_CONFIRM' && print.sourceId === sourceId;
    if (isUsed) return this.show(ring);

    const cleaned = await this.files.read(customerId, source.cleanedAssetId);
    const [artworkAssetId] = await this.artworks.store(customerId, cleaned, [
      print,
    ]);
    try {
      const replaced = await this.engravings.usePrint({
        orderId,
        customerId,
        place,
        sourceId,
        artworkAssetId,
      });
      if (replaced) void this.files.discard([replaced]);
    } catch (error: unknown) {
      // An error does not say that nothing was written.
      if (!(await this.engravings.isArtworkUsed(artworkAssetId))) {
        void this.files.discard([artworkAssetId]);
      }
      throw error;
    }
    return this.show(ring);
  }

  async confirm(request: RingEngravingConfirmRequest): Promise<RingEngravings> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const ring = requireRing(request, customerId);
    const { order, becameReady } = await this.engravings.confirm({
      ...ring,
      token: request.engravingToken,
    });
    if (becameReady && !(await this.isGivenOutAlone())) {
      this.notices.readyToAssign(order, ring.ringItemId);
    }
    return this.show(ring);
  }

  /** Then a Manager only hears of a ring for which nobody was found. */
  private isGivenOutAlone(): Promise<boolean> {
    return this.settings.get('auto_assign_work').catch(() => false);
  }

  async retake(request: RingEngravingRetakeRequest): Promise<RingEngravings> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const ring = requireRing(request, customerId);
    const { orderId, ringItemId } = ring;
    const removed = await this.engravings.retake({
      orderId,
      customerId,
      place: { ringItemId, zoneCode: request.zoneCode },
    });
    if (removed) void this.files.discard([removed]);
    return this.show(ring);
  }

  private async show(ring: CustomerRing): Promise<RingEngravings> {
    const { order, engravings, isReady } = await this.engravings.find(ring);
    const links = new AssetLinks();
    const shown = engravings.map((item) => ({
      engravingId: item.id,
      engravingType: item.engravingType,
      zoneCode: item.zoneCode,
      status: item.status,
      nextStep: order.isProcessing ? nextStepOf(item) : undefined,
      text: item.text,
      font: item.config.font,
      heightMm: item.config.height_mm,
      style: item.config.style,
      segmentStartMs: item.config.segment_start_ms,
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      artwork: item.artworkAssetId ? links.to(item.artworkAssetId) : undefined,
      confirmedAt: item.confirmedAt?.toISOString(),
    }));
    await this.links.attachPrivateUrls(links.all);
    // Nobody confirms a drawing they could not see.
    const canConfirm =
      shown.some(({ nextStep }) => nextStep === 'CONFIRM') &&
      links.all.every(({ url }) => url);
    return {
      ringItemId: ring.ringItemId,
      engravings: shown,
      engravingToken: canConfirm ? engravingTokenOf(engravings) : undefined,
      readyToAssign: isReady,
    };
  }
}

function requireRing(
  { orderId, ringItemId }: RingEngravingsRequest,
  customerId: string,
): CustomerRing {
  if (!isUUID(orderId)) throw refusal(ORDER_REASONS.NOT_FOUND);
  if (!isUUID(ringItemId)) throw refusal(ORDER_REASONS.RING_NOT_FOUND);
  return {
    orderId: orderId.toLowerCase(),
    ringItemId: ringItemId.toLowerCase(),
    customerId,
  };
}
