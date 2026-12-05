import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { GemstoneSelectionItem } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { resolveGemstoneSelections } from '../../../shared/gemstone-configuration/infrastructure/resolve-gemstone-selections';
import type { ValidatedGemstoneSelection } from '../../../shared/gemstone-configuration/domain/validated-gemstone-selection';
import type {
  CartActor,
  CartDraftRecord,
  CartRecord,
  CartRepository,
  CreateCartDraftInput,
  DesignShareCodeRecord,
  UpdateCartDraftInput,
} from '../application/cart.repository';

const VARIANT_INCLUDE = {
  include: {
    materials: { select: { name: true } },
    ring_templates: { select: { code: true, name: true } },
  },
} as const;

const ACTIVE_CART_INCLUDE = {
  ring_design_drafts: {
    where: { status: 'IN_CART' },
    include: { template_variants: VARIANT_INCLUDE },
    orderBy: { created_at: 'desc' },
  },
} as const;

function cartOwner(actor: CartActor) {
  if (actor.userId) return { user_id: actor.userId };
  if (actor.guestSessionId) return { guest_session_id: actor.guestSessionId };
  throw new BadRequestException('A cart owner is required');
}

function activeCart(at: Date): Prisma.cartsWhereInput {
  return {
    status: 'ACTIVE',
    OR: [{ expires_at: null }, { expires_at: { gt: at } }],
  };
}

async function lockCartOwner(
  tx: Prisma.TransactionClient,
  actor: CartActor,
): Promise<void> {
  const key = actor.userId
    ? `cart:user:${actor.userId.toLowerCase()}`
    : `cart:guest:${actor.guestSessionId}`;
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

function readActiveCart(
  tx: Prisma.TransactionClient,
  actor: CartActor,
  at: Date,
) {
  return tx.carts.findFirst({
    where: { ...cartOwner(actor), ...activeCart(at) },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    include: ACTIVE_CART_INCLUDE,
  });
}

type DraftWithVariantRow = Prisma.ring_design_draftsGetPayload<{
  include: {
    template_variants: typeof VARIANT_INCLUDE;
  };
}>;

type DraftRow = DraftWithVariantRow & {
  carts?: {
    user_id: string | null;
    guest_session_id: string | null;
    status: string;
    expires_at: Date | null;
  } | null;
};

type CartRow = Prisma.cartsGetPayload<{
  include: {
    ring_design_drafts: {
      include: {
        template_variants: typeof VARIANT_INCLUDE;
      };
    };
  };
}>;

function toDraftRecord(row: DraftRow): CartDraftRecord {
  return {
    id: row.id,
    cartId: row.cart_id ?? undefined,
    ownerUserId: row.owner_user_id ?? undefined,
    guestSessionId: row.guest_session_id ?? undefined,
    cartOwnerUserId: row.carts?.user_id ?? undefined,
    cartGuestSessionId: row.carts?.guest_session_id ?? undefined,
    cartStatus: row.carts?.status,
    cartExpiresAt: row.carts?.expires_at ?? undefined,
    templateVariantId: row.template_variant_id,
    targetSize: Number(row.target_size),
    personalizationPackage: row.personalization_package,
    memoryEnabled: row.memory_enabled,
    gemstoneConfigJson: row.gemstone_config_json,
    estimatedPrice: row.estimated_price ? Number(row.estimated_price) : 0,
    currency: row.currency,
    estimatedPriceAt: row.estimated_price_at ?? undefined,
    status: row.status,
    createdAt: row.created_at,
    variant: row.template_variants
      ? {
          standardSize: Number(row.template_variants.standard_size),
          materialName: row.template_variants.materials.name,
          templateCode: row.template_variants.ring_templates.code,
          templateName: row.template_variants.ring_templates.name,
        }
      : undefined,
  };
}

function toCartRecord(row: CartRow): CartRecord {
  return {
    id: row.id,
    userId: row.user_id ?? undefined,
    guestSessionId: row.guest_session_id ?? undefined,
    status: row.status,
    expiresAt: row.expires_at ?? undefined,
    drafts: row.ring_design_drafts.map((d) => toDraftRecord(d)),
  };
}

@Injectable()
export class PrismaCartRepository implements CartRepository {
  constructor(private readonly prisma: PrismaService) {}

  validateGemstoneSelections(
    variantId: string,
    selections: readonly GemstoneSelectionItem[],
  ): Promise<ValidatedGemstoneSelection[]> {
    return resolveGemstoneSelections(this.prisma, variantId, selections);
  }

  async findActiveCartByActor(
    actor: CartActor,
  ): Promise<CartRecord | undefined> {
    const row = await readActiveCart(this.prisma, actor, new Date());
    return row ? toCartRecord(row) : undefined;
  }

  async findOrCreateActiveCart(
    actor: CartActor,
    expiresAt?: Date,
  ): Promise<CartRecord> {
    const owner = cartOwner(actor);
    return this.prisma.$transaction(async (tx) => {
      await lockCartOwner(tx, actor);
      const now = new Date();
      await tx.carts.updateMany({
        where: { ...owner, status: 'ACTIVE', expires_at: { lte: now } },
        data: { status: 'EXPIRED', updated_at: now },
      });
      const existing = await readActiveCart(tx, actor, now);
      if (existing) return toCartRecord(existing);
      const created = await tx.carts.create({
        data: {
          ...owner,
          status: 'ACTIVE',
          expires_at: expiresAt ?? null,
        },
        include: ACTIVE_CART_INCLUDE,
      });
      return toCartRecord(created);
    });
  }

  async findDraftById(draftId: string): Promise<CartDraftRecord | undefined> {
    const row = await this.prisma.ring_design_drafts.findUnique({
      where: { id: draftId },
      include: {
        carts: true,
        template_variants: VARIANT_INCLUDE,
      },
    });

    return row ? toDraftRecord(row) : undefined;
  }

  async createDraft(data: CreateCartDraftInput): Promise<CartDraftRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM design.carts WHERE id = ${data.cartId}::uuid FOR NO KEY UPDATE`;
      const cart = await tx.carts.findFirst({
        where: {
          id: data.cartId,
          ...cartOwner({
            userId: data.ownerUserId,
            guestSessionId: data.guestSessionId,
          }),
          ...activeCart(new Date()),
        },
        select: { id: true },
      });
      if (!cart) throw new ConflictException('The cart is no longer active');
      return tx.ring_design_drafts.create({
        data: {
          cart_id: data.cartId,
          owner_user_id: data.ownerUserId ?? null,
          guest_session_id: data.guestSessionId ?? null,
          template_variant_id: data.templateVariantId,
          target_size: data.targetSize,
          gemstone_config_json: data.gemstoneConfigJson,
          personalization_package: data.personalizationPackage,
          memory_enabled: data.memoryEnabled,
          estimated_price: data.estimatedPrice,
          currency: data.currency,
          estimated_price_at: new Date(),
          status: 'IN_CART',
        },
        include: {
          template_variants: VARIANT_INCLUDE,
        },
      });
    });

    return toDraftRecord(row);
  }

  async updateDraft(
    draftId: string,
    data: UpdateCartDraftInput,
  ): Promise<CartDraftRecord> {
    const row = await this.prisma.ring_design_drafts.update({
      where: { id: draftId, status: 'IN_CART' },
      data: {
        updated_at: new Date(),
        ...(data.targetSize !== undefined
          ? { target_size: data.targetSize }
          : {}),
        ...(data.personalizationPackage !== undefined
          ? { personalization_package: data.personalizationPackage }
          : {}),
        ...(data.memoryEnabled !== undefined
          ? { memory_enabled: data.memoryEnabled }
          : {}),
        ...(data.gemstoneConfigJson !== undefined
          ? { gemstone_config_json: data.gemstoneConfigJson }
          : {}),
        ...(data.estimatedPrice !== undefined
          ? {
              estimated_price: data.estimatedPrice,
              estimated_price_at: data.estimatedPriceAt ?? new Date(),
            }
          : {}),
      },
      include: {
        template_variants: VARIANT_INCLUDE,
      },
    });

    return toDraftRecord(row);
  }

  async deleteDraft(draftId: string): Promise<void> {
    await this.prisma.ring_design_drafts.delete({
      where: { id: draftId },
    });
  }

  async abandonActiveCart(
    actor: CartActor,
    expectedCartId: string,
  ): Promise<boolean> {
    const owner = cartOwner(actor);
    return this.prisma.$transaction(async (tx) => {
      await lockCartOwner(tx, actor);
      const now = new Date();
      const cart = await readActiveCart(tx, actor, now);
      if (cart?.id !== expectedCartId) return false;
      const updated = await tx.carts.updateMany({
        where: { id: expectedCartId, ...owner, ...activeCart(now) },
        data: { status: 'ABANDONED', updated_at: now },
      });
      return updated.count === 1;
    });
  }

  async createDesignShareCode(params: {
    draftId: string;
    codeHash: string;
    expiresAt: Date;
  }): Promise<DesignShareCodeRecord> {
    const row = await this.prisma.design_codes.create({
      data: {
        ring_design_draft_id: params.draftId,
        code_hash: params.codeHash,
        status: 'ACTIVE',
        expires_at: params.expiresAt,
      },
    });

    return {
      id: row.id,
      ringDesignDraftId: row.ring_design_draft_id,
      status: row.status,
      expiresAt: row.expires_at,
    };
  }

  async findDesignCodeById(
    linkId: string,
    draftId: string,
  ): Promise<DesignShareCodeRecord | undefined> {
    const row = await this.prisma.design_codes.findFirst({
      where: {
        id: linkId,
        ring_design_draft_id: draftId,
      },
    });

    return row
      ? {
          id: row.id,
          ringDesignDraftId: row.ring_design_draft_id,
          status: row.status,
          expiresAt: row.expires_at,
        }
      : undefined;
  }

  async revokeDesignShareCode(linkId: string): Promise<void> {
    await this.prisma.design_codes.update({
      where: { id: linkId },
      data: {
        status: 'REVOKED',
        revoked_at: new Date(),
      },
    });
  }
}
