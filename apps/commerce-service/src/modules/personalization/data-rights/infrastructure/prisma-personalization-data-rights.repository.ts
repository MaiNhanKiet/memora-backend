import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  PERSONALIZATION_KEY_PREFIX,
  collectPersonalizationObjectKeys,
  purgedAttemptMetadata,
} from '../../source-retention/domain/order-source-retention';
import { findOrderSourceIds } from '../../source-retention/infrastructure/prisma-order-source-purge.repository';
import type {
  ArtworkRetentionState,
  CompleteOrderErasureInput,
  DataSubjectExportData,
  DataSubjectFileRef,
  LockedRingArtwork,
  OrderErasureState,
  PendingArtworkRetention,
  PersonalizationDataRightsRepository,
} from '../application/personalization-data-rights.repository';
import {
  auditMetadataOf,
  erasedSourceMetadata,
} from '../domain/personalization-erasure';

/** Claim statuses that no longer hold a ring (same list as after-sales TERMINAL_CLAIM_STATUSES). */
const TERMINAL_CLAIM_STATUSES = ['CLOSED', 'REJECTED', 'CANCELLED'];

function jsonRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function personalizationKey(value: unknown): value is string {
  return (
    typeof value === 'string' && value.startsWith(PERSONALIZATION_KEY_PREFIX)
  );
}

function stringArray(value: Prisma.JsonValue): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

const iso = (value: Date | null | undefined) => value?.toISOString() ?? null;

@Injectable()
export class PrismaPersonalizationDataRightsRepository implements PersonalizationDataRightsRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findCustomerOrderIds(customerIdentityId: string): Promise<string[]> {
    const [consents, sources] = await Promise.all([
      this.prisma.consents.findMany({
        where: { customer_identity_id: customerIdentityId },
        select: { order_id: true },
      }),
      this.prisma.personalization_sources.findMany({
        where: { owner_customer_identity_id: customerIdentityId },
        select: {
          metadata_json: true,
          source_bindings: { select: { order_id: true } },
          capture_sessions: { select: { order_id: true } },
        },
      }),
    ]);
    const ids = new Set<string>();
    for (const { order_id } of consents) if (order_id) ids.add(order_id);
    for (const source of sources) {
      source.source_bindings.forEach(({ order_id }) => ids.add(order_id));
      if (source.capture_sessions) ids.add(source.capture_sessions.order_id);
      const orderId = jsonRecord(source.metadata_json)?.orderId;
      if (typeof orderId === 'string') ids.add(orderId);
    }
    return [...ids].sort();
  }

  async getOrderErasureState(orderId: string): Promise<OrderErasureState> {
    const [purge, lock] = await Promise.all([
      this.prisma.order_source_purges.findUnique({
        where: { order_id: orderId },
        select: { order_id: true },
      }),
      this.prisma.design_locks.findFirst({
        where: { order_id: orderId, status: 'ACTIVE' },
        select: {
          id: true,
          design_lock_items: {
            select: { ring_item_id: true, ring_item_version_id: true },
          },
        },
      }),
    ]);
    return {
      orderId,
      purgeScheduled: purge !== null,
      lockedRings: lock ? await this.lockedRings(lock) : undefined,
      recordedKeys: await this.recordedKeys(this.prisma, orderId),
    };
  }

  /** The artwork the lock engraves: package SVG/DXF and the locked version's placement vector. */
  private async lockedRings(lock: {
    id: string;
    design_lock_items: { ring_item_id: string; ring_item_version_id: string }[];
  }): Promise<LockedRingArtwork[]> {
    const versionIds = lock.design_lock_items.map(
      (item) => item.ring_item_version_id,
    );
    const [packages, placements] = await Promise.all([
      this.prisma.production_packages.findMany({
        where: { design_lock_id: lock.id },
        select: {
          ring_item_id: true,
          laser_svg_asset_key: true,
          laser_dxf_asset_key: true,
        },
      }),
      this.prisma.personalization_placements.findMany({
        where: { ring_item_version_id: { in: versionIds } },
        select: { ring_item_version_id: true, vector_asset_key: true },
      }),
    ]);
    return lock.design_lock_items.map((item) => {
      const keys = new Set<string>();
      for (const pkg of packages) {
        if (pkg.ring_item_id !== item.ring_item_id) continue;
        if (personalizationKey(pkg.laser_svg_asset_key))
          keys.add(pkg.laser_svg_asset_key);
        if (personalizationKey(pkg.laser_dxf_asset_key))
          keys.add(pkg.laser_dxf_asset_key);
      }
      for (const placement of placements) {
        if (
          placement.ring_item_version_id === item.ring_item_version_id &&
          personalizationKey(placement.vector_asset_key)
        )
          keys.add(placement.vector_asset_key);
      }
      return {
        ringItemId: item.ring_item_id,
        ringItemVersionId: item.ring_item_version_id,
        artworkKeys: [...keys].sort(),
      };
    });
  }

  private async recordedKeys(
    db: Prisma.TransactionClient,
    orderId: string,
  ): Promise<string[]> {
    const sourceIds = await findOrderSourceIds(db, orderId);
    const [sources, attempts, placements] = await Promise.all([
      db.personalization_sources.findMany({
        where: { id: { in: sourceIds } },
        select: {
          raw_asset_key: true,
          processed_asset_key: true,
          vector_asset_key: true,
          metadata_json: true,
        },
      }),
      db.capture_attempts.findMany({
        where: { capture_sessions: { is: { order_id: orderId } } },
        select: { metadata_json: true },
      }),
      db.personalization_placements.findMany({
        where: { personalization_source_id: { in: sourceIds } },
        select: { vector_asset_key: true },
      }),
    ]);
    return collectPersonalizationObjectKeys([sources, attempts, placements]);
  }

  completeOrderErasure(input: CompleteOrderErasureInput): Promise<void> {
    const { orderId, now, keptKeys } = input;
    return this.prisma.$transaction(async (tx) => {
      const sourceIds = await findOrderSourceIds(tx, orderId);

      const attempts = await tx.capture_attempts.findMany({
        where: { capture_sessions: { is: { order_id: orderId } } },
        select: { id: true, metadata_json: true },
      });
      let captureAttempts = 0;
      for (const attempt of attempts) {
        const metadata = purgedAttemptMetadata(attempt.metadata_json, now);
        if (metadata === undefined) continue;
        await tx.capture_attempts.update({
          where: { id: attempt.id },
          data: { metadata_json: metadata as Prisma.InputJsonObject },
        });
        captureAttempts += 1;
      }

      // Placements of versions that were not locked point at deleted renders (vector_asset_key is
      // NOT NULL); the locked versions' placements keep their artwork until the warranty ends.
      const placements = await tx.personalization_placements.deleteMany({
        where: {
          personalization_source_id: { in: sourceIds },
          vector_asset_key: { notIn: [...keptKeys] },
        },
      });

      const sources = await tx.personalization_sources.findMany({
        where: { id: { in: sourceIds } },
        select: { id: true, vector_asset_key: true, metadata_json: true },
      });
      for (const source of sources) {
        const keepVector =
          source.vector_asset_key !== null &&
          keptKeys.has(source.vector_asset_key);
        const alreadyErased =
          jsonRecord(source.metadata_json)?.erasure !== undefined;
        await tx.personalization_sources.update({
          where: { id: source.id },
          data: {
            raw_asset_key: null,
            raw_checksum: null,
            processed_asset_key: null,
            ...(!keepVector && {
              vector_asset_key: null,
              vector_checksum: null,
            }),
            ...(!alreadyErased && {
              metadata_json: erasedSourceMetadata(
                source.metadata_json,
                input.requestId,
                now,
              ) as Prisma.InputJsonObject,
            }),
          },
        });
      }

      // A repeat keeps the first row (request id, erasure time and counts).
      await tx.personalization_erasures.createMany({
        data: input.rings.map((ring) => ({
          order_id: orderId,
          ring_item_id: ring.ringItemId,
          ring_item_version_id: ring.ringItemVersionId,
          customer_identity_id: input.customerIdentityId,
          request_id: input.requestId,
          erased_at: now,
          artwork_keys: [...ring.artworkKeys],
          artwork_deleted_at: ring.artworkKeys.length === 0 ? now : null,
          result_json: {
            objectsDeleted: input.objectsDeleted,
            sources: sources.length,
            captureAttempts,
            placements: placements.count,
          },
        })),
        skipDuplicates: true,
      });
    });
  }

  async readExport(customerIdentityId: string): Promise<DataSubjectExportData> {
    const [consents, sources, sessions, claims] = await Promise.all([
      this.prisma.consents.findMany({
        where: { customer_identity_id: customerIdentityId },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        include: { consent_ring_items: { select: { ring_item_id: true } } },
      }),
      this.prisma.personalization_sources.findMany({
        where: { owner_customer_identity_id: customerIdentityId },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.capture_sessions.findMany({
        where: {
          OR: [
            { consents: { customer_identity_id: customerIdentityId } },
            {
              personalization_sources: {
                is: { owner_customer_identity_id: customerIdentityId },
              },
            },
          ],
        },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        include: {
          capture_attempts: { orderBy: { attempt_no: 'asc' } },
        },
      }),
      this.prisma.claims.findMany({
        where: { requester_customer_identity_id: customerIdentityId },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        include: { claim_events: { orderBy: { occurred_at: 'asc' } } },
      }),
    ]);

    const files: DataSubjectFileRef[] = [];
    for (const session of sessions) {
      for (const attempt of session.capture_attempts) {
        const imageKey = jsonRecord(attempt.metadata_json)?.imageKey;
        if (personalizationKey(imageKey))
          files.push({
            path: `fingerprint/session-${session.id}/attempt-${attempt.attempt_no}`,
            key: imageKey,
          });
      }
    }
    for (const source of sources) {
      if (!personalizationKey(source.raw_asset_key)) continue;
      files.push({
        path: `${source.source_type === 'SOUNDWAVE' ? 'soundwave' : 'fingerprint'}/${source.id}/original`,
        key: source.raw_asset_key,
      });
    }

    return {
      files,
      document: {
        consents: consents.map((consent) => ({
          id: consent.id,
          consentType: consent.consent_type,
          policyVersion: consent.policy_version,
          status: consent.status,
          orderId: consent.order_id,
          personalizationSourceId: consent.personalization_source_id,
          ringItemIds: consent.consent_ring_items.map(
            (item) => item.ring_item_id,
          ),
          channel: consent.channel,
          acceptedAt: iso(consent.accepted_at),
          revokedAt: iso(consent.revoked_at),
          createdAt: iso(consent.created_at),
        })),
        personalizationSources: sources.map((source) => ({
          id: source.id,
          sourceType: source.source_type,
          status: source.status,
          capturedAt: iso(source.captured_at),
          acceptedAt: iso(source.accepted_at),
          deletedAt: iso(source.deleted_at),
          deleteReason: source.delete_reason,
          createdAt: iso(source.created_at),
          metadata: auditMetadataOf(source.metadata_json),
        })),
        captureSessions: sessions.map((session) => ({
          id: session.id,
          orderId: session.order_id,
          consentId: session.consent_id,
          sourcePlanMode: session.source_plan_mode,
          status: session.status,
          acceptedSourceId: session.accepted_source_id,
          startedAt: iso(session.started_at),
          endedAt: iso(session.ended_at),
          failureReason: session.failure_reason,
          attempts: session.capture_attempts.map((attempt) => ({
            attemptNo: attempt.attempt_no,
            result: attempt.result,
            failureReason: attempt.failure_reason,
            attemptedAt: iso(attempt.attempted_at),
          })),
        })),
        // Staff ids, assignment, evidence metadata and photo keys are internal and not exported.
        claims: claims.map((claim) => ({
          id: claim.id,
          claimNo: claim.claim_no,
          claimType: claim.claim_type,
          orderId: claim.order_id,
          ringItemId: claim.ring_item_id,
          issueCategory: claim.issue_category,
          description: claim.description,
          discoveredAt: iso(claim.discovered_at),
          requestedResolution: claim.requested_resolution,
          status: claim.status,
          submittedAt: iso(claim.submitted_at),
          resolvedAt: iso(claim.resolved_at),
          closedAt: iso(claim.closed_at),
          cancellationReason: claim.cancellation_reason,
          createdAt: iso(claim.created_at),
          events: claim.claim_events.map((event) => ({
            eventType: event.event_type,
            fromStatus: event.from_status,
            toStatus: event.to_status,
            decisionCode: event.decision_code,
            reason: event.reason,
            occurredAt: iso(event.occurred_at),
          })),
        })),
      },
    };
  }

  async findPendingArtwork(
    limit: number,
    afterId?: string,
  ): Promise<PendingArtworkRetention[]> {
    const rows = await this.prisma.personalization_erasures.findMany({
      where: {
        artwork_deleted_at: null,
        ...(afterId !== undefined && { id: { gt: afterId } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: {
        id: true,
        order_id: true,
        ring_item_id: true,
        artwork_keys: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      ringItemId: row.ring_item_id,
      artworkKeys: stringArray(row.artwork_keys),
    }));
  }

  async findOtherPendingArtworkKeys(exceptId: string): Promise<Set<string>> {
    const rows = await this.prisma.personalization_erasures.findMany({
      where: { artwork_deleted_at: null, id: { not: exceptId } },
      select: { artwork_keys: true },
    });
    return new Set(rows.flatMap((row) => stringArray(row.artwork_keys)));
  }

  async getArtworkRetentionState(
    orderId: string,
    ringItemId: string,
  ): Promise<ArtworkRetentionState> {
    const [handover, openClaims] = await Promise.all([
      // The sale handover: not a claim return; order-scoped or for this ring.
      this.prisma.handover_records.findFirst({
        where: {
          order_id: orderId,
          claim_id: null,
          OR: [{ ring_item_id: null }, { ring_item_id: ringItemId }],
        },
        orderBy: { completed_at: 'asc' },
        select: { completed_at: true },
      }),
      this.prisma.claims.count({
        where: {
          ring_item_id: ringItemId,
          status: { notIn: TERMINAL_CLAIM_STATUSES },
        },
      }),
    ]);
    return {
      handedOverAt: handover?.completed_at,
      hasOpenClaim: openClaims > 0,
    };
  }

  completeArtworkDeletion(
    id: string,
    deletedKeys: readonly string[],
    now: Date,
  ): Promise<void> {
    const keys = [...deletedKeys];
    return this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        { artwork_deleted_at: Date | null; result_json: Prisma.JsonValue }[]
      >`
        SELECT artwork_deleted_at, result_json FROM personalization.personalization_erasures
        WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (!row || row.artwork_deleted_at) return;
      let placements = 0;
      if (keys.length > 0) {
        // vector_asset_key is NOT NULL: the placement row goes with its artwork (as the C2 purge).
        placements = (
          await tx.personalization_placements.deleteMany({
            where: { vector_asset_key: { in: keys } },
          })
        ).count;
        await tx.personalization_sources.updateMany({
          where: { vector_asset_key: { in: keys } },
          data: { vector_asset_key: null, vector_checksum: null },
        });
        await tx.production_packages.updateMany({
          where: { laser_svg_asset_key: { in: keys } },
          data: { laser_svg_asset_key: null },
        });
        await tx.production_packages.updateMany({
          where: { laser_dxf_asset_key: { in: keys } },
          data: { laser_dxf_asset_key: null },
        });
      }
      await tx.personalization_erasures.update({
        where: { id },
        data: {
          artwork_deleted_at: now,
          last_attempt_at: now,
          attempt_count: { increment: 1 },
          last_error: null,
          result_json: {
            ...(jsonRecord(row.result_json) ?? {}),
            artworkObjectsDeleted: keys.length,
            artworkPlacementsDeleted: placements,
          },
        },
      });
    });
  }

  async recordArtworkFailure(id: string, now: Date, message: string) {
    await this.prisma.personalization_erasures.updateMany({
      where: { id, artwork_deleted_at: null },
      data: {
        last_attempt_at: now,
        attempt_count: { increment: 1 },
        last_error: message.slice(0, 500),
      },
    });
  }
}
