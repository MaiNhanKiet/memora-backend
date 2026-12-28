import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { readArtworkState } from '../../shared/source-processing/application/artwork-state';
import type {
  DiscardInput,
  RecaptureCandidate,
  RecaptureRepository,
} from '../application/recapture.repository';
import { sourceErrors, SourceReason } from '../application/sources.errors';

@Injectable()
export class PrismaRecaptureRepository implements RecaptureRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findCandidate(
    sourceId: string,
  ): Promise<RecaptureCandidate | undefined> {
    const row = await this.prisma.personalization_sources.findFirst({
      where: { id: sourceId, status: { not: 'DELETED' } },
      select: {
        id: true,
        source_type: true,
        status: true,
        capture_sessions: {
          select: {
            order_id: true,
            consent_id: true,
            consents: { select: { status: true } },
          },
        },
        source_bindings: {
          where: { released_at: null },
          select: { ring_item_id: true },
        },
      },
    });
    if (row === null) {
      return undefined;
    }
    return {
      sourceId: row.id,
      sourceType: row.source_type,
      status: row.status,
      orderId: row.capture_sessions?.order_id,
      consentId: row.capture_sessions?.consent_id,
      consentStatus: row.capture_sessions?.consents.status,
      ringItemIds: row.source_bindings.map((binding) => binding.ring_item_id),
    };
  }

  discard(input: DiscardInput): Promise<readonly string[] | undefined> {
    return this.prisma.$transaction(async (tx) => {
      // Same key as createSession, so a discard and a new capture cannot interleave.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`capture-consent:${input.consentId}`}, 0))`;
      // The use case checked consent before the transaction; withdrawing it can happen in
      // between, so read it again under the lock.
      const consent = await tx.consents.findUnique({
        where: { id: input.consentId },
        select: { status: true },
      });
      if (consent?.status !== 'ACCEPTED') {
        throw sourceErrors.conflict(SourceReason.CONSENT_NOT_ACCEPTED);
      }
      const source = await tx.personalization_sources.findFirst({
        where: { id: input.sourceId, status: { not: 'DELETED' } },
        select: {
          raw_asset_key: true,
          processed_asset_key: true,
          vector_asset_key: true,
          metadata_json: true,
        },
      });
      if (source === null) {
        return undefined;
      }
      const metadata: Record<string, unknown> =
        typeof source.metadata_json === 'object' &&
        source.metadata_json !== null &&
        !Array.isArray(source.metadata_json)
          ? { ...(source.metadata_json as Record<string, unknown>) }
          : {};
      metadata.recaptureApproval = {
        managerUserId: input.managerUserId,
        approvedAt: input.now.toISOString(),
      };
      await tx.personalization_sources.update({
        where: { id: input.sourceId },
        data: {
          status: 'DELETED',
          deleted_at: input.now,
          delete_reason: input.reason,
          metadata_json: metadata as Prisma.InputJsonValue,
        },
      });
      await tx.source_bindings.updateMany({
        where: {
          personalization_source_id: input.sourceId,
          released_at: null,
        },
        data: { released_at: input.now },
      });

      const artwork = readArtworkState(metadata);
      const keys = [
        source.raw_asset_key,
        source.processed_asset_key,
        source.vector_asset_key,
        artwork?.baseKey,
        ...Object.values(artwork?.versions ?? {}).flatMap((version) => [
          version.svgKey,
          version.pngKey,
        ]),
      ].filter((key): key is string => typeof key === 'string' && key !== '');
      return [...new Set(keys)];
    });
  }
}
