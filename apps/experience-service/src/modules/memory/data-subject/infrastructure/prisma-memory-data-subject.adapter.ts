import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  EXPERIENCE_OBJECT_STORE,
  type ExperienceObjectStorePort,
} from '../../../shared/experience-object-store/experience-object-store.port';
import { isMemoryAssetKey } from '../../contents/application/memory-asset-key.policy';
import type {
  MemoryDataSubjectPort,
  MemoryExport,
} from '../application/memory-data-subject.port';

/** Statuses whose card still holds memory data the owner may erase. */
const ERASABLE_CARD_STATUSES = ['PENDING', 'ACTIVE', 'DISABLED'];

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

/** Prefix of every media object of a card (see `isMemoryAssetKey`). */
function cardMediaPrefix(cardId: string): string {
  return `memories/${cardId}/`;
}

@Injectable()
export class PrismaMemoryDataSubjectAdapter implements MemoryDataSubjectPort {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EXPERIENCE_OBJECT_STORE)
    private readonly store: ExperienceObjectStorePort,
  ) {}

  async exportOwnerMemories(customerIdentityId: string): Promise<MemoryExport> {
    const cards = await this.prisma.memory_cards.findMany({
      where: { owner_customer_identity_id: customerIdentityId },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      include: {
        memory_contents: {
          where: { status: { in: ['ACTIVE', 'HIDDEN'] }, deleted_at: null },
          orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
        },
        access_grants: { orderBy: [{ created_at: 'asc' }, { id: 'asc' }] },
        memory_templates: { select: { code: true } },
      },
    });
    const media: { path: string; key: string }[] = [];
    const data = {
      cards: cards.map((card) => ({
        id: card.id,
        ringItemId: card.ring_item_id,
        ownerEmail: card.owner_email,
        status: card.status,
        hasPin: card.pin_hash !== null,
        templateCode: card.memory_templates?.code ?? null,
        activatedAt: iso(card.activated_at),
        createdAt: iso(card.created_at),
        updatedAt: iso(card.updated_at),
        contents: card.memory_contents.map((content) => {
          const file =
            content.asset_key !== null &&
            isMemoryAssetKey(content.asset_key, card.id)
              ? `memory/${card.id}/${content.id}-${content.asset_key.split('/').pop() ?? 'media'}`
              : undefined;
          if (file !== undefined && content.asset_key !== null)
            media.push({ path: file, key: content.asset_key });
          return {
            id: content.id,
            contentType: content.content_type,
            title: content.title,
            textContent: content.text_content,
            sortOrder: content.sort_order,
            status: content.status,
            layout: content.layout_json,
            file: file ?? null,
            createdAt: iso(content.created_at),
            updatedAt: iso(content.updated_at),
          };
        }),
        accessGrants: card.access_grants.map((grant) => ({
          id: grant.id,
          granteeEmail: grant.grantee_email,
          status: grant.status,
          inviteExpiresAt: iso(grant.invite_expires_at),
          acceptedAt: iso(grant.accepted_at),
          revokedAt: iso(grant.revoked_at),
          lastAccessedAt: iso(grant.last_accessed_at),
          createdAt: iso(grant.created_at),
        })),
      })),
    };
    return { data, media };
  }

  readMedia(key: string, maxBytes: number): Promise<Uint8Array | undefined> {
    return this.store.getObject(key, maxBytes);
  }

  async revokeOwnerAccess(
    customerIdentityId: string,
    revokedByUserId: string | undefined,
    now: Date,
  ) {
    const result = await this.prisma.access_grants.updateMany({
      where: {
        status: { in: ['PENDING', 'ACTIVE'] },
        memory_cards: { owner_customer_identity_id: customerIdentityId },
      },
      data: {
        status: 'REVOKED',
        revoked_at: now,
        revoked_by_user_id: revokedByUserId ?? null,
        invitation_token_hash: null,
        session_token_hash: null,
      },
    });
    return { revoked: result.count };
  }

  async eraseOwnerCards(customerIdentityId: string, now: Date) {
    const result = await this.prisma.memory_cards.updateMany({
      where: {
        owner_customer_identity_id: customerIdentityId,
        status: { in: ERASABLE_CARD_STATUSES },
      },
      data: {
        status: 'ERASED',
        pin_hash: null,
        pin_failed_attempts: 0,
        pin_locked_until: null,
        pin_updated_at: null,
        // The erased card keeps no customisation; the template itself stays in the catalog.
        template_id: null,
        updated_at: now,
      },
    });
    return { erased: result.count };
  }

  async deleteErasedCardMedia(customerIdentityId: string) {
    const cards = await this.prisma.memory_cards.findMany({
      where: {
        owner_customer_identity_id: customerIdentityId,
        status: 'ERASED',
      },
      select: {
        id: true,
        memory_contents: { select: { asset_key: true } },
      },
    });
    const keys = new Set<string>();
    for (const card of cards) {
      for (const { asset_key } of card.memory_contents)
        if (asset_key !== null && isMemoryAssetKey(asset_key, card.id))
          keys.add(asset_key);
      // Uploads that were never attached to a content row live under the same prefix.
      for (const key of await this.store.listObjectKeys(
        cardMediaPrefix(card.id),
      ))
        keys.add(key);
    }
    for (const key of keys) await this.store.deleteObject(key);
    return { objectsDeleted: keys.size };
  }

  async deleteErasedCardContents(customerIdentityId: string) {
    const result = await this.prisma.memory_contents.deleteMany({
      where: {
        memory_cards: {
          owner_customer_identity_id: customerIdentityId,
          status: 'ERASED',
        },
      },
    });
    return { deleted: result.count };
  }
}
