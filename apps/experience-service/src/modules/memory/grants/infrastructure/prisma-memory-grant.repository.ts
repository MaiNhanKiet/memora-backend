import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  access_grants,
  memory_cards,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { MemoryCardRecord } from '../../cards/application/memory-card.repository';
import type {
  CreateMemoryGrantInput,
  LinkGrantToAccountInput,
  MemoryAccessGrantRecord,
  MemoryAccessGrantWithCardRecord,
  MemoryGrantRepository,
} from '../application/memory-grant.repository';

type AccessGrantWithCardRow = Prisma.access_grantsGetPayload<{
  include: { memory_cards: true };
}>;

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

function toMemoryAccessGrantRecord(
  row: access_grants,
): MemoryAccessGrantRecord {
  return {
    id: row.id,
    memoryCardId: row.memory_card_id,
    granteeEmail: row.grantee_email,
    granteeUserId: row.grantee_user_id ?? undefined,
    status: row.status,
    inviteExpiresAt: row.invite_expires_at ?? undefined,
    acceptedAt: row.accepted_at ?? undefined,
    lastAccessedAt: row.last_accessed_at ?? undefined,
    createdAt: row.created_at,
  };
}

function toMemoryAccessGrantWithCardRecord(
  row: AccessGrantWithCardRow,
): MemoryAccessGrantWithCardRecord {
  return {
    ...toMemoryAccessGrantRecord(row),
    card: row.memory_cards ? toMemoryCardRecord(row.memory_cards) : undefined,
  };
}

@Injectable()
export class PrismaMemoryGrantRepository implements MemoryGrantRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createGrant(
    data: CreateMemoryGrantInput,
  ): Promise<MemoryAccessGrantRecord | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const [card] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM memory.memory_cards
        WHERE id = ${data.memoryCardId}::uuid
          AND owner_customer_identity_id = ${data.ownerCustomerIdentityId}::uuid
          AND status = 'ACTIVE'
          AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!card) return undefined;

      const created = await tx.access_grants.create({
        data: {
          memory_card_id: card.id,
          grantee_email: data.granteeEmail.toLowerCase(),
          invitation_token_hash: data.invitationTokenHash,
          invite_expires_at: data.inviteExpiresAt,
          status: 'PENDING',
        },
      });
      return toMemoryAccessGrantRecord(created);
    });
  }

  async listGrantsByCardId(
    cardId: string,
  ): Promise<readonly MemoryAccessGrantRecord[]> {
    const rows = await this.prisma.access_grants.findMany({
      where: {
        memory_card_id: cardId,
      },
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toMemoryAccessGrantRecord);
  }

  async findGrantById(
    grantId: string,
  ): Promise<MemoryAccessGrantWithCardRecord | undefined> {
    const row = await this.prisma.access_grants.findUnique({
      where: { id: grantId },
      include: {
        memory_cards: true,
      },
    });
    return row ? toMemoryAccessGrantWithCardRecord(row) : undefined;
  }

  async findSessionByHash(
    sessionHash: string,
  ): Promise<MemoryAccessGrantWithCardRecord | undefined> {
    const row = await this.prisma.access_grants.findUnique({
      where: { session_token_hash: sessionHash },
      include: { memory_cards: true },
    });
    return row ? toMemoryAccessGrantWithCardRecord(row) : undefined;
  }

  async findByTokenHash(
    tokenHash: string,
  ): Promise<MemoryAccessGrantWithCardRecord | undefined> {
    const row = await this.prisma.access_grants.findFirst({
      where: {
        invitation_token_hash: tokenHash,
      },
      include: {
        memory_cards: true,
      },
    });
    return row ? toMemoryAccessGrantWithCardRecord(row) : undefined;
  }

  async revokeGrant(
    grantId: string,
    revokedByUserId?: string,
  ): Promise<MemoryAccessGrantRecord> {
    const [updated] = await this.prisma.access_grants.updateManyAndReturn({
      where: { id: grantId, status: { not: 'REVOKED' } },
      data: {
        status: 'REVOKED',
        revoked_at: new Date(),
        revoked_by_user_id: revokedByUserId ?? null,
      },
    });
    const grant =
      updated ??
      (await this.prisma.access_grants.findUniqueOrThrow({
        where: { id: grantId },
      }));
    return toMemoryAccessGrantRecord(grant);
  }

  async markAccepted(
    grantId: string,
    tokenHash: string,
    sessionHash: string,
  ): Promise<MemoryAccessGrantRecord | undefined> {
    const now = new Date();
    const [updated] = await this.prisma.access_grants.updateManyAndReturn({
      where: {
        id: grantId,
        status: 'PENDING',
        invitation_token_hash: tokenHash,
        invite_expires_at: { gt: now },
        memory_cards: { deleted_at: null, status: 'ACTIVE' },
      },
      data: {
        status: 'ACTIVE',
        accepted_at: now,
        session_token_hash: sessionHash,
      },
    });
    return updated ? toMemoryAccessGrantRecord(updated) : undefined;
  }

  async updateLastAccessed(grantId: string): Promise<boolean> {
    const result = await this.prisma.access_grants.updateMany({
      where: { id: grantId, status: 'ACTIVE' },
      data: { last_accessed_at: new Date() },
    });
    return result.count === 1;
  }

  async linkToAccount(
    input: LinkGrantToAccountInput,
  ): Promise<MemoryAccessGrantRecord | undefined> {
    const now = new Date();
    const [updated] = await this.prisma.access_grants.updateManyAndReturn({
      where: {
        id: input.grantId,
        invitation_token_hash: input.tokenHash,
        grantee_user_id: null,
        status: input.expectedStatus,
        ...(input.expectedStatus === 'PENDING'
          ? { invite_expires_at: { gt: now } }
          : {}),
        memory_cards: { deleted_at: null, status: 'ACTIVE' },
      },
      data: {
        grantee_user_id: input.granteeUserId,
        linked_to_account_at: now,
        accepted_at: input.acceptedAt,
        status: 'ACTIVE',
      },
    });
    return updated ? toMemoryAccessGrantRecord(updated) : undefined;
  }

  async findLinkedGrant(
    cardId: string,
    granteeUserId: string,
  ): Promise<MemoryAccessGrantWithCardRecord | undefined> {
    const row = await this.prisma.access_grants.findFirst({
      where: {
        memory_card_id: cardId,
        grantee_user_id: granteeUserId,
        status: 'ACTIVE',
      },
      include: { memory_cards: true },
      orderBy: { created_at: 'desc' },
    });
    return row ? toMemoryAccessGrantWithCardRecord(row) : undefined;
  }
}
