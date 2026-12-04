import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  BoundSourceRecord,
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
  readonly mapping_version: string;
  readonly constraints_hash: string | null;
  readonly placement_hash: string;
  readonly updated_at: Date;
}

const CUSTOMER_APPROVAL = 'CUSTOMER_APPROVAL';

@Injectable()
export class PrismaPlacementRepository implements PlacementRepository {
  constructor(private readonly prisma: PrismaService) {}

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
      vector_asset_key: write.vectorAssetKey,
      constraints_hash: write.constraintsHash,
      placement_hash: write.placementHash,
    };
    const row = await this.prisma.personalization_placements.upsert({
      where: { ring_item_version_id: write.ringItemVersionId },
      create: {
        ring_item_version_id: write.ringItemVersionId,
        created_by_customer_identity_id: write.customerIdentityId,
        ...data,
      },
      update: { ...data, updated_at: new Date() },
    });
    return toRecord(row);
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
    vectorAssetKey: row.vector_asset_key,
    mappingVersion: row.mapping_version,
    constraintsHash: row.constraints_hash ?? '',
    placementHash: row.placement_hash,
    updatedAt: row.updated_at,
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
