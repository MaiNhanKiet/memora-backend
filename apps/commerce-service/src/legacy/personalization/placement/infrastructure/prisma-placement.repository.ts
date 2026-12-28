import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  ApprovalReviewRecord,
  ArCheckWrite,
  BoundSourceRecord,
  ManagerReviewWrite,
  PlacementRecord,
  PlacementRepository,
  PlacementWrite,
} from '../application/placement.repository';

interface DecimalLike {
  toNumber(): number;
}

interface PlacementRow {
  readonly ring_item_version_id: string;
  readonly personalization_source_id: string;
  readonly surface_id: string | null;
  readonly surface_type: string | null;
  readonly center_u_mm: DecimalLike | null;
  readonly center_angle_deg: DecimalLike | null;
  readonly axial_offset_mm: DecimalLike;
  readonly width_mm: DecimalLike;
  readonly height_mm: DecimalLike;
  readonly rotation_deg: DecimalLike;
  readonly segment_start_ms: number | null;
  readonly segment_end_ms: number | null;
  readonly vector_asset_key: string;
  readonly wave_style: string | null;
  readonly mapping_version: string;
  readonly constraints_hash: string | null;
  readonly placement_hash: string;
  readonly updated_at: Date;
  readonly ar_verdict: string | null;
  readonly ar_artwork_sha256: string | null;
  readonly ar_checker_version: string | null;
  readonly ar_checked_at: Date | null;
  readonly ring_wavecode_renders: number;
}

const CUSTOMER_APPROVAL = 'CUSTOMER_APPROVAL';
const MANAGER_REVIEW = 'MANAGER_REVIEW';

@Injectable()
export class PrismaPlacementRepository implements PlacementRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  withVersionLock<T>(
    ringItemVersionId: string,
    work: () => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`ring-item-version:${ringItemVersionId}`}, 0))`;
        return work();
      },
      { maxWait: 5_000, timeout: 20_000 },
    );
  }

  async findBoundSource(
    ringItemId: string,
    ownerCustomerIdentityId: string,
  ): Promise<BoundSourceRecord | undefined> {
    const binding = await this.prisma.source_bindings.findFirst({
      where: {
        ring_item_id: ringItemId,
        released_at: null,
        personalization_sources: {
          owner_customer_identity_id: ownerCustomerIdentityId,
          status: { not: 'DELETED' },
        },
      },
      select: {
        personalization_sources: {
          select: {
            id: true,
            source_type: true,
            status: true,
            metadata_json: true,
            raw_asset_key: true,
          },
        },
      },
    });
    const source = binding?.personalization_sources;
    if (source === undefined) {
      return undefined;
    }
    return {
      sourceId: source.id,
      sourceType: source.source_type,
      status: source.status,
      ...(source.raw_asset_key === null
        ? {}
        : { rawAssetKey: source.raw_asset_key }),
      metadata: asRecord(source.metadata_json),
    };
  }

  async hasAcceptedConsent(
    ringItemId: string,
    ownerCustomerIdentityId: string,
  ): Promise<boolean> {
    const consent = await this.prisma.consents.findFirst({
      where: {
        customer_identity_id: ownerCustomerIdentityId,
        status: 'ACCEPTED',
        revoked_at: null,
        consent_ring_items: { some: { ring_item_id: ringItemId } },
        personalization_sources: {
          source_bindings: {
            some: { ring_item_id: ringItemId, released_at: null },
          },
        },
      },
      select: { id: true },
    });
    return consent !== null;
  }

  async findPlacement(
    ringItemVersionId: string,
  ): Promise<PlacementRecord | undefined> {
    const row = await this.prisma.personalization_placements.findUnique({
      where: { ring_item_version_id: ringItemVersionId },
    });
    return row === null ? undefined : toRecord(row);
  }

  async savePlacement(write: PlacementWrite): Promise<PlacementRecord> {
    const data = {
      personalization_source_id: write.sourceId,
      surface_id: write.surfaceId,
      surface_type: write.surfaceType,
      center_u_mm: write.centerUMm ?? null,
      center_angle_deg: write.centerAngleDeg ?? null,
      axial_offset_mm: write.centerVMm,
      width_mm: write.widthMm,
      height_mm: write.heightMm,
      rotation_deg: write.rotationDeg,
      mapping_version: write.mappingVersion,
      segment_start_ms: write.segmentStartMs ?? null,
      segment_end_ms: write.segmentEndMs ?? null,
      wave_style: write.waveStyle ?? null,
      vector_asset_key: write.vectorAssetKey,
      constraints_hash: write.constraintsHash,
      placement_hash: write.placementHash,
      // A new save invalidates the earlier result; the AR check writes a fresh one.
      ar_verdict: null,
      ar_artwork_sha256: null,
      ar_checker_version: null,
      ar_checked_at: null,
    };
    const row = await this.prisma.personalization_placements.upsert({
      where: { ring_item_version_id: write.ringItemVersionId },
      create: {
        ring_item_version_id: write.ringItemVersionId,
        created_by_customer_identity_id: write.customerIdentityId,
        ...data,
        ring_wavecode_renders: write.countsRingRender === true ? 1 : 0,
      },
      update: {
        ...data,
        updated_at: new Date(),
        ...(write.countsRingRender === true && {
          ring_wavecode_renders: { increment: 1 },
        }),
      },
    });
    return toRecord(row);
  }

  async saveArCheck(write: ArCheckWrite): Promise<boolean> {
    const result = await this.prisma.personalization_placements.updateMany({
      where: {
        ring_item_version_id: write.ringItemVersionId,
        placement_hash: write.placementHash,
      },
      data: {
        ar_verdict: write.verdict,
        ar_artwork_sha256: write.artworkSha256 ?? null,
        ar_checker_version: write.checkerVersion ?? null,
        ar_checked_at: write.checkedAt ?? null,
      },
    });
    return result.count > 0;
  }

  async findLatestApprovalHash(
    ringItemVersionId: string,
  ): Promise<string | undefined> {
    const review = await this.prisma.design_reviews.findFirst({
      where: {
        ring_item_version_id: ringItemVersionId,
        review_type: CUSTOMER_APPROVAL,
        decision: 'APPROVE',
      },
      orderBy: [{ reviewed_at: 'desc' }, { created_at: 'desc' }],
      select: { review_evidence_json: true },
    });
    return review === null ? undefined : hashOf(review.review_evidence_json);
  }

  async recordApproval(
    ringItemVersionId: string,
    customerIdentityId: string,
    placementHash: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.design_reviews.findMany({
        where: {
          ring_item_version_id: ringItemVersionId,
          review_type: CUSTOMER_APPROVAL,
          decision: 'APPROVE',
        },
        select: { review_evidence_json: true },
      });
      if (
        existing.some(
          (row) => hashOf(row.review_evidence_json) === placementHash,
        )
      ) {
        return false;
      }
      await tx.design_reviews.create({
        data: {
          ring_item_version_id: ringItemVersionId,
          review_type: CUSTOMER_APPROVAL,
          decision: 'APPROVE',
          actor_customer_identity_id: customerIdentityId,
          review_evidence_json: { placementHash },
        },
      });
      return true;
    });
  }

  async listPendingApprovals(): Promise<readonly ApprovalReviewRecord[]> {
    const decided = await this.prisma.design_reviews.findMany({
      where: { review_type: MANAGER_REVIEW, decision: 'APPROVE' },
      select: { ring_item_version_id: true },
      distinct: ['ring_item_version_id'],
    });
    const rows = await this.prisma.design_reviews.findMany({
      where: {
        review_type: CUSTOMER_APPROVAL,
        decision: 'APPROVE',
        ring_item_version_id: {
          notIn: decided.map((row) => row.ring_item_version_id),
        },
      },
      orderBy: [{ reviewed_at: 'asc' }, { created_at: 'asc' }],
    });
    const latest = new Map<string, ApprovalReviewRecord>();
    for (const row of rows) {
      const hash = hashOf(row.review_evidence_json);
      if (hash !== undefined) {
        // Rows are oldest first, so a later row of the same version replaces the earlier one.
        latest.set(row.ring_item_version_id, {
          reviewId: row.id,
          ringItemVersionId: row.ring_item_version_id,
          approvedAt: row.reviewed_at,
          placementHash: hash,
          isLatest: true,
        });
      }
    }
    return [...latest.values()].sort(
      (a, b) => a.approvedAt.getTime() - b.approvedAt.getTime(),
    );
  }

  async findApprovalReview(
    reviewId: string,
  ): Promise<ApprovalReviewRecord | undefined> {
    const row = await this.prisma.design_reviews.findFirst({
      where: {
        id: reviewId,
        review_type: CUSTOMER_APPROVAL,
        decision: 'APPROVE',
      },
    });
    const hash = row === null ? undefined : hashOf(row.review_evidence_json);
    if (row === null || hash === undefined) {
      return undefined;
    }
    const newer = await this.prisma.design_reviews.findFirst({
      where: {
        ring_item_version_id: row.ring_item_version_id,
        review_type: CUSTOMER_APPROVAL,
        decision: 'APPROVE',
        id: { not: row.id },
        OR: [
          { reviewed_at: { gt: row.reviewed_at } },
          { reviewed_at: row.reviewed_at, created_at: { gt: row.created_at } },
        ],
      },
      select: { id: true },
    });
    return {
      reviewId: row.id,
      ringItemVersionId: row.ring_item_version_id,
      approvedAt: row.reviewed_at,
      placementHash: hash,
      isLatest: newer === null,
    };
  }

  async findOrderIdsOfSource(sourceId: string): Promise<readonly string[]> {
    const rows = await this.prisma.source_bindings.findMany({
      where: { personalization_source_id: sourceId },
      select: { order_id: true },
      distinct: ['order_id'],
    });
    return rows.map((row) => row.order_id);
  }

  async findSourceById(
    sourceId: string,
  ): Promise<BoundSourceRecord | undefined> {
    const source = await this.prisma.personalization_sources.findUnique({
      where: { id: sourceId },
      select: {
        id: true,
        source_type: true,
        status: true,
        metadata_json: true,
        raw_asset_key: true,
      },
    });
    return source === null
      ? undefined
      : {
          sourceId: source.id,
          sourceType: source.source_type,
          status: source.status,
          ...(source.raw_asset_key === null
            ? {}
            : { rawAssetKey: source.raw_asset_key }),
          metadata: asRecord(source.metadata_json),
        };
  }

  async findActiveBoundSource(
    ringItemId: string,
  ): Promise<BoundSourceRecord | undefined> {
    const binding = await this.prisma.source_bindings.findFirst({
      where: { ring_item_id: ringItemId, released_at: null },
      select: {
        personalization_sources: {
          select: { id: true, source_type: true, status: true },
        },
      },
    });
    const source = binding?.personalization_sources;
    return source === undefined
      ? undefined
      : {
          sourceId: source.id,
          sourceType: source.source_type,
          status: source.status,
          metadata: {},
        };
  }

  async findLatestManagerDecision(
    ringItemVersionId: string,
  ): Promise<'APPROVE' | 'REQUEST_CHANGES' | undefined> {
    const row = await this.prisma.design_reviews.findFirst({
      where: {
        ring_item_version_id: ringItemVersionId,
        review_type: MANAGER_REVIEW,
      },
      orderBy: [{ reviewed_at: 'desc' }, { created_at: 'desc' }],
      select: { decision: true },
    });
    return row?.decision === 'APPROVE' || row?.decision === 'REQUEST_CHANGES'
      ? row.decision
      : undefined;
  }

  async recordManagerReview(write: ManagerReviewWrite): Promise<void> {
    await this.prisma.design_reviews.create({
      data: {
        ring_item_version_id: write.ringItemVersionId,
        review_type: MANAGER_REVIEW,
        decision: write.decision,
        actor_user_id: write.actorUserId,
        notes: write.notes ?? null,
        review_evidence_json: { placementHash: write.placementHash },
      },
    });
  }
}

function toRecord(row: PlacementRow): PlacementRecord {
  return {
    ringItemVersionId: row.ring_item_version_id,
    sourceId: row.personalization_source_id,
    surfaceId: row.surface_id ?? '',
    surfaceType: row.surface_type ?? 'CYLINDER',
    centerUMm:
      row.center_u_mm === null ? undefined : row.center_u_mm.toNumber(),
    centerAngleDeg:
      row.center_angle_deg === null
        ? undefined
        : row.center_angle_deg.toNumber(),
    centerVMm: row.axial_offset_mm.toNumber(),
    widthMm: row.width_mm.toNumber(),
    heightMm: row.height_mm.toNumber(),
    rotationDeg: row.rotation_deg.toNumber(),
    segmentStartMs: row.segment_start_ms ?? undefined,
    segmentEndMs: row.segment_end_ms ?? undefined,
    waveStyle: row.wave_style ?? undefined,
    vectorAssetKey: row.vector_asset_key,
    mappingVersion: row.mapping_version,
    constraintsHash: row.constraints_hash ?? '',
    placementHash: row.placement_hash,
    updatedAt: row.updated_at,
    ringWavecodeRenders: row.ring_wavecode_renders,
    ...(row.ar_verdict === null ? {} : { arVerdict: row.ar_verdict }),
    ...(row.ar_artwork_sha256 === null
      ? {}
      : { arArtworkSha256: row.ar_artwork_sha256 }),
    ...(row.ar_checker_version === null
      ? {}
      : { arCheckerVersion: row.ar_checker_version }),
    ...(row.ar_checked_at === null ? {} : { arCheckedAt: row.ar_checked_at }),
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function hashOf(evidence: unknown): string | undefined {
  const hash = asRecord(evidence).placementHash;
  return typeof hash === 'string' ? hash : undefined;
}
