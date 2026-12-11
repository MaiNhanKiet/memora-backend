import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  memory_cards,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  EDITABLE_MEMORY_CARD_STATUSES,
  type MemoryCardRecord,
  type MemoryCardRepository,
  type MemoryCardWithGrantsRecord,
  type PinVerificationInput,
  type PinVerificationResult,
  type ProvisionMemoryCardInput,
  type SetCardTemplateOptions,
  type SetCardTemplateOutcome,
} from '../application/memory-card.repository';

type MemoryCardWithGrantsRow = Prisma.memory_cardsGetPayload<{
  include: { access_grants: true };
}>;

type MemoryCardPinRow = Pick<
  memory_cards,
  'pin_hash' | 'pin_failed_attempts' | 'pin_locked_until'
>;

function pinUpdateData(pinHash: string, now: Date) {
  return {
    pin_hash: pinHash,
    pin_updated_at: now,
    pin_failed_attempts: 0,
    pin_locked_until: null,
    updated_at: now,
  };
}

function toMemoryCardRecord(row: memory_cards): MemoryCardRecord {
  return {
    id: row.id,
    ringItemId: row.ring_item_id,
    ownerCustomerIdentityId: row.owner_customer_identity_id,
    ownerEmail: row.owner_email,
    status: row.status,
    activatedAt: row.activated_at ?? undefined,
    pinHash: row.pin_hash ?? undefined,
    pinFailedAttempts: row.pin_failed_attempts,
    pinLockedUntil: row.pin_locked_until ?? undefined,
    pinUpdatedAt: row.pin_updated_at ?? undefined,
    arTargetAssetKey: row.ar_target_asset_key ?? undefined,
    templateId: row.template_id ?? undefined,
    templateVersion: row.template_version ?? undefined,
    signatureVisible: row.signature_visible,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? undefined,
  };
}

function toMemoryCardWithGrantsRecord(
  row: MemoryCardWithGrantsRow,
): MemoryCardWithGrantsRecord {
  return {
    ...toMemoryCardRecord(row),
    accessGrants: row.access_grants.map((grant) => ({
      id: grant.id,
      status: grant.status,
      granteeUserId: grant.grantee_user_id ?? undefined,
    })),
  };
}

@Injectable()
export class PrismaMemoryCardRepository implements MemoryCardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listCardsByOwner(
    ownerCustomerIdentityId: string,
    skip: number,
    take: number,
  ): Promise<{
    readonly items: readonly MemoryCardRecord[];
    readonly total: number;
  }> {
    const where = {
      owner_customer_identity_id: ownerCustomerIdentityId,
      deleted_at: null,
    };

    const [items, total] = await Promise.all([
      this.prisma.memory_cards.findMany({
        where,
        skip,
        take,
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.memory_cards.count({ where }),
    ]);

    return { items: items.map(toMemoryCardRecord), total };
  }

  async listCardsForAccount(
    ownerCustomerIdentityId: string,
    granteeUserId: string,
    skip: number,
    take: number,
  ): Promise<{
    readonly items: readonly MemoryCardRecord[];
    readonly total: number;
  }> {
    const where: Prisma.memory_cardsWhereInput = {
      deleted_at: null,
      OR: [
        { owner_customer_identity_id: ownerCustomerIdentityId },
        {
          access_grants: {
            some: { grantee_user_id: granteeUserId, status: 'ACTIVE' },
          },
        },
      ],
    };

    const [items, total] = await Promise.all([
      this.prisma.memory_cards.findMany({
        where,
        skip,
        take,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.memory_cards.count({ where }),
    ]);

    return { items: items.map(toMemoryCardRecord), total };
  }

  async findById(
    cardId: string,
  ): Promise<MemoryCardWithGrantsRecord | undefined> {
    const row = await this.prisma.memory_cards.findFirst({
      where: {
        id: cardId,
        deleted_at: null,
      },
      include: {
        access_grants: true,
      },
    });
    return row ? toMemoryCardWithGrantsRecord(row) : undefined;
  }

  async findByRingItemId(
    ringItemId: string,
  ): Promise<MemoryCardRecord | undefined> {
    const row = await this.prisma.memory_cards.findFirst({
      where: {
        ring_item_id: ringItemId,
        deleted_at: null,
      },
    });
    return row ? toMemoryCardRecord(row) : undefined;
  }

  async listArScanTargets(limit: number): Promise<MemoryCardRecord[]> {
    const rows = await this.prisma.memory_cards.findMany({
      where: {
        status: 'ACTIVE',
        deleted_at: null,
        ar_target_asset_key: { not: null },
        pin_hash: { not: null },
      },
      orderBy: [{ updated_at: 'desc' }, { id: 'asc' }],
      take: limit,
    });
    return rows.map(toMemoryCardRecord);
  }

  async setArTargetAssetKey(
    ringItemId: string,
    arTargetAssetKey: string,
  ): Promise<boolean> {
    const result = await this.prisma.memory_cards.updateMany({
      where: { ring_item_id: ringItemId, deleted_at: null },
      data: { ar_target_asset_key: arTargetAssetKey, updated_at: new Date() },
    });
    return result.count > 0;
  }

  async provisionCard(
    data: ProvisionMemoryCardInput,
  ): Promise<MemoryCardRecord> {
    const existing = await this.findByRingItemId(data.ringItemId);
    if (existing) {
      return existing;
    }
    const now = new Date();
    const created = await this.prisma.memory_cards.create({
      data: {
        ring_item_id: data.ringItemId,
        owner_customer_identity_id: data.ownerCustomerIdentityId,
        owner_email: data.ownerEmail,
        status: 'PENDING',
        created_at: now,
        updated_at: now,
      },
    });
    return toMemoryCardRecord(created);
  }

  async activateCard(
    cardId: string,
    initialPinHash?: string,
  ): Promise<MemoryCardRecord | undefined> {
    const now = new Date();
    const [updated] = await this.prisma.memory_cards.updateManyAndReturn({
      where: { id: cardId, status: 'PENDING', deleted_at: null },
      data: {
        status: 'ACTIVE',
        activated_at: now,
        ...(initialPinHash
          ? {
              pin_hash: initialPinHash,
              pin_updated_at: now,
              pin_failed_attempts: 0,
              pin_locked_until: null,
            }
          : {}),
        updated_at: now,
      },
    });
    return updated ? toMemoryCardRecord(updated) : undefined;
  }

  async setupPin(
    cardId: string,
    pinHash: string,
  ): Promise<MemoryCardRecord | undefined> {
    const [updated] = await this.prisma.memory_cards.updateManyAndReturn({
      where: { id: cardId, status: 'ACTIVE', deleted_at: null, pin_hash: null },
      data: pinUpdateData(pinHash, new Date()),
    });
    return updated ? toMemoryCardRecord(updated) : undefined;
  }

  async resetVerifiedPin(
    cardId: string,
    expectedPinHash: string,
    newPinHash: string,
  ): Promise<MemoryCardRecord | undefined> {
    const [updated] = await this.prisma.memory_cards.updateManyAndReturn({
      where: {
        id: cardId,
        status: 'ACTIVE',
        deleted_at: null,
        pin_hash: expectedPinHash,
      },
      data: pinUpdateData(newPinHash, new Date()),
    });
    return updated ? toMemoryCardRecord(updated) : undefined;
  }

  async changeVerifiedPin(
    cardId: string,
    expectedPinHash: string,
    newPinHash: string,
  ): Promise<MemoryCardRecord | undefined> {
    const now = new Date();
    const [updated] = await this.prisma.memory_cards.updateManyAndReturn({
      where: {
        id: cardId,
        status: 'ACTIVE',
        deleted_at: null,
        pin_hash: expectedPinHash,
        OR: [{ pin_locked_until: null }, { pin_locked_until: { lte: now } }],
      },
      data: pinUpdateData(newPinHash, now),
    });
    return updated ? toMemoryCardRecord(updated) : undefined;
  }

  async applyPinVerification(
    input: PinVerificationInput,
  ): Promise<PinVerificationResult> {
    return this.prisma.$transaction(async (tx) => {
      // Serialize attempts on this card and recheck the hash after PIN verification.
      const [card] = await tx.$queryRaw<MemoryCardPinRow[]>`
        SELECT pin_hash, pin_failed_attempts, pin_locked_until
        FROM memory.memory_cards
        WHERE id = ${input.cardId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!card || card.pin_hash !== input.expectedPinHash) {
        return { kind: 'stale' };
      }

      const now = new Date();
      const currentLock = card.pin_locked_until;
      if (currentLock && currentLock > now) {
        return { kind: 'locked', lockedUntil: currentLock };
      }

      const failedAttempts = input.matches
        ? 0
        : (currentLock ? 0 : card.pin_failed_attempts) + 1;
      const lockedUntil =
        failedAttempts >= input.maxFailedAttempts
          ? new Date(now.getTime() + input.lockDurationMs)
          : null;
      if (failedAttempts !== card.pin_failed_attempts || currentLock) {
        await tx.memory_cards.update({
          where: { id: input.cardId },
          data: {
            pin_failed_attempts: failedAttempts,
            pin_locked_until: lockedUntil,
            updated_at: now,
          },
        });
      }
      return input.matches
        ? { kind: 'verified' }
        : { kind: 'invalid', failedAttempts };
    });
  }

  setCardTemplate(
    cardId: string,
    ownerCustomerIdentityId: string,
    templateId: string | null,
    options: SetCardTemplateOptions = {},
  ): Promise<SetCardTemplateOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const [card] = await tx.$queryRaw<
        {
          status: string;
          template_id: string | null;
          template_version: number | null;
          signature_visible: boolean;
        }[]
      >`
        SELECT status, template_id, template_version, signature_visible
        FROM memory.memory_cards
        WHERE id = ${cardId}::uuid
          AND owner_customer_identity_id = ${ownerCustomerIdentityId}::uuid
          AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!card) return { kind: 'card_not_found' } as const;
      if (!EDITABLE_MEMORY_CARD_STATUSES.includes(card.status)) {
        return { kind: 'card_not_editable' } as const;
      }
      const sameTemplate = card.template_id === templateId;

      let templateVersion: number | null = null;
      if (templateId !== null) {
        // Shared lock: an Admin deactivating, deleting or versioning the template waits for this choice.
        const [template] = await tx.$queryRaw<
          { status: string; template_version: number }[]
        >`
          SELECT status, template_version FROM memory.memory_templates
          WHERE id = ${templateId}::uuid
          FOR SHARE
        `;
        if (!template || (!sameTemplate && template.status !== 'ACTIVE')) {
          return { kind: 'template_unavailable' } as const;
        }
        if (
          options.expectedVersion !== undefined &&
          options.expectedVersion !== template.template_version
        ) {
          return {
            kind: 'version_changed',
            currentVersion: template.template_version,
          } as const;
        }
        // D2: the card keeps its pinned version until the owner chooses the template again.
        templateVersion =
          sameTemplate &&
          options.expectedVersion === undefined &&
          card.template_version !== null
            ? card.template_version
            : template.template_version;
      }
      const signatureVisible =
        options.signatureVisible ?? card.signature_visible;

      if (
        sameTemplate &&
        templateVersion === card.template_version &&
        signatureVisible === card.signature_visible
      ) {
        return {
          kind: 'unchanged',
          templateVersion: templateVersion ?? undefined,
          signatureVisible,
        } as const;
      }
      // updated_at is left alone on purpose: it is the content revision (T5).
      await tx.memory_cards.update({
        where: { id: cardId },
        data: {
          template_id: templateId,
          template_version: templateVersion,
          signature_visible: signatureVisible,
        },
      });
      return {
        kind: 'updated',
        templateVersion: templateVersion ?? undefined,
        signatureVisible,
      } as const;
    });
  }
}
