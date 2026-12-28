import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CART_ALREADY_CLAIMED,
  CART_CLAIM_IN_PROGRESS,
  type ClaimGuestCartResponse,
  type GemstoneSelectionItem,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { resolveGemstoneSelections } from '../../../shared/gemstone-configuration/infrastructure/resolve-gemstone-selections';
import { inspectVariantChange } from './inspect-variant-change';
import { findSellableStock } from '../../../shared/sellable-stock/infrastructure/find-sellable-stock';
import type { SellableStock } from '../../../shared/sellable-stock/domain/sellable-stock';
import type { ValidatedGemstoneSelection } from '../../../shared/gemstone-configuration/domain/validated-gemstone-selection';
import { estimatePriceInTransaction } from '../../../pricing/pricing-core/infrastructure/prisma-pricing.repository';
import {
  buildGemstoneConfigJson,
  extractMaintenancePlan,
  parseGemstoneSelections,
} from '../application/cart.mapper';
import { computeDesignCodeSourceRevision } from '../application/design-code-revision';
import { assertCartMemoryAllowed } from '../application/cart.validation';
import type {
  CartActor,
  CartDraftPrice,
  DesignCodeSource,
  CartDraftRecord,
  CartRecord,
  CartRepository,
  CreateCartDraftInput,
  DesignShareCodeRecord,
  UpdateCartDraftInput,
  VariantChangeInspection,
} from '../application/cart.repository';

const VARIANT_INCLUDE = {
  include: {
    materials: { select: { name: true } },
    ring_templates: {
      select: { id: true, code: true, name: true, glb_asset_key: true },
    },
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

/**
 * FE review 10/12 item 02. The claim holds this key exclusively for its whole transaction; a guest
 * draft write takes it shared without waiting. Shared, so two tabs writing the same guest cart (or
 * a GET /cart opening it under `cart:guest:<id>`) never fail each other; only a running claim does.
 */
function guestClaimLockKey(guestSessionId: string): string {
  return `cart:guest-claim:${guestSessionId}`;
}

async function lockGuestClaim(
  tx: Prisma.TransactionClient,
  guestSessionId: string,
): Promise<void> {
  const key = guestClaimLockKey(guestSessionId);
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

/**
 * A guest draft write (create, update, delete, design code redeem) answers 409 instead of waiting
 * when the guest session is being claimed, and never changes a guest cart already claimed.
 * Account writes are unchanged.
 */
async function guardGuestCartWrite(
  tx: Prisma.TransactionClient,
  actor: CartActor,
  cartId: string | undefined,
): Promise<void> {
  if (actor.userId || !actor.guestSessionId) return;
  const key = guestClaimLockKey(actor.guestSessionId);
  const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`
    SELECT pg_try_advisory_xact_lock_shared(hashtextextended(${key}, 0)) AS locked`;
  if (!lock?.locked) {
    throw new ConflictException(
      `${CART_CLAIM_IN_PROGRESS}: the guest cart is being moved to your account; reload the cart when it finishes`,
    );
  }
  if (!cartId) return;
  const cart = await tx.carts.findUnique({
    where: { id: cartId },
    select: { claimed_at: true },
  });
  if (cart?.claimed_at) throw guestCartAlreadyClaimed();
}

function guestCartAlreadyClaimed(): ConflictException {
  return new ConflictException(
    `${CART_ALREADY_CLAIMED}: the guest cart was already moved to an account cart`,
  );
}

/** The result stored by a claim, returned again when the same user repeats it. */
function storedClaimResult(cart: {
  claimed_into_cart_id: string | null;
  claimed_drafts_json: Prisma.JsonValue;
}): ClaimGuestCartResponse {
  const stored = cart.claimed_drafts_json;
  const record: Prisma.JsonObject =
    stored && typeof stored === 'object' && !Array.isArray(stored)
      ? stored
      : {};
  return {
    cartId: cart.claimed_into_cart_id ?? '',
    drafts: Array.isArray(record.drafts)
      ? (record.drafts as unknown as ClaimGuestCartResponse['drafts'])
      : [],
    issues: Array.isArray(record.issues)
      ? (record.issues as unknown as ClaimGuestCartResponse['issues'])
      : [],
  };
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

async function lockCartRows(
  tx: Prisma.TransactionClient,
  ...ids: string[]
): Promise<void> {
  for (const id of [...new Set(ids)].sort()) {
    await tx.$queryRaw`SELECT id FROM design.carts WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
  }
}

async function lookupDraft(tx: Prisma.TransactionClient, id: string) {
  return tx.ring_design_drafts.findUnique({
    where: { id },
    include: { carts: true, template_variants: VARIANT_INCLUDE },
  });
}

async function requireOpenCart(
  tx: Prisma.TransactionClient,
  id: string | undefined,
  actor: CartActor,
) {
  if (!id) throw new ConflictException('The cart is no longer active');
  const cart = await tx.carts.findFirst({
    where: { id, ...cartOwner(actor), ...activeCart(new Date()) },
    select: { id: true },
  });
  if (!cart) throw new ConflictException('The cart is no longer active');
  return cart.id;
}

async function requireUnchangedDraft(
  tx: Prisma.TransactionClient,
  source: CartDraftRecord,
  actor: CartActor,
) {
  const cartId = await requireOpenCart(tx, source.cartId, actor);
  const row = await lookupDraft(tx, source.id);
  if (
    !row ||
    row.status !== 'IN_CART' ||
    row.cart_id !== cartId ||
    row.updated_at.getTime() !== source.updatedAt?.getTime()
  ) {
    throw new ConflictException(
      'The draft changed or is no longer in the cart',
    );
  }
  return row;
}

async function priceDraftAt(
  tx: Prisma.TransactionClient,
  draft: CartDraftRecord,
  selections: GemstoneSelectionItem[],
  at: Date,
): Promise<CartDraftPrice> {
  const priced = await estimatePriceInTransaction(
    tx,
    {
      templateVariantId: draft.templateVariantId,
      targetSize: draft.targetSize,
      personalizationPackage: draft.personalizationPackage,
      maintenancePlan:
        extractMaintenancePlan(draft.gemstoneConfigJson) ?? 'NONE',
      gemstoneOptionIds: [],
      gemstoneConfiguration: { items: selections },
    },
    at,
  );
  return {
    total: Number(priced.estimate.estimatedTotal.toFixed(2)),
    currency: priced.estimate.currency,
    certifiedPriceVersionIds: priced.estimate.gemstoneLineItems.flatMap(
      ({ priceVersionId }, index) =>
        selections[index]?.certifiedGemstoneId && priceVersionId
          ? [priceVersionId]
          : [],
    ),
  };
}

async function openActiveCart(
  tx: Prisma.TransactionClient,
  actor: CartActor,
  now: Date,
  expiresAt?: Date,
) {
  const owner = cartOwner(actor);
  await tx.carts.updateMany({
    where: { ...owner, status: 'ACTIVE', expires_at: { lte: now } },
    data: { status: 'EXPIRED', updated_at: now },
  });
  const existing = await readActiveCart(tx, actor, now);
  if (existing) return existing;
  return tx.carts.create({
    data: { ...owner, status: 'ACTIVE', expires_at: expiresAt ?? null },
    include: ACTIVE_CART_INCLUDE,
  });
}

function insertDraft(
  tx: Prisma.TransactionClient,
  data: CreateCartDraftInput,
  id?: string,
) {
  return tx.ring_design_drafts.create({
    data: {
      id,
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
    include: { template_variants: VARIANT_INCLUDE },
  });
}

const DESIGN_CODE_HASH_PREFIX = 'handoff:';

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
    updatedAt: row.updated_at,
    variant: row.template_variants
      ? {
          standardSize: Number(row.template_variants.standard_size),
          materialName: row.template_variants.materials.name,
          templateCode: row.template_variants.ring_templates.code,
          templateName: row.template_variants.ring_templates.name,
          glbAssetKey: row.template_variants.ring_templates.glb_asset_key,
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
  constructor(private readonly prisma: LegacyPrismaService) {}

  validateGemstoneSelections(
    variantId: string,
    selections: readonly GemstoneSelectionItem[],
  ): Promise<ValidatedGemstoneSelection[]> {
    return resolveGemstoneSelections(this.prisma, variantId, selections);
  }

  findSellableStock(input: {
    variantIds: readonly string[];
    gemstoneOptionIds: readonly string[];
  }): Promise<SellableStock> {
    return findSellableStock(this.prisma, input);
  }

  inspectVariantChange(input: {
    currentVariantId: string;
    newVariantId: string;
    selections: readonly GemstoneSelectionItem[];
  }): Promise<VariantChangeInspection> {
    return inspectVariantChange(this.prisma, input);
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
    return this.prisma.$transaction(async (tx) => {
      await lockCartOwner(tx, actor);
      return toCartRecord(
        await openActiveCart(tx, actor, new Date(), expiresAt),
      );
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

  async createDraft(
    data: CreateCartDraftInput,
    duplicate?: { id: string; source: CartDraftRecord },
  ): Promise<CartDraftRecord> {
    const actor = {
      userId: data.ownerUserId,
      guestSessionId: data.guestSessionId,
    };
    return this.prisma.$transaction(async (tx) => {
      await guardGuestCartWrite(tx, actor, data.cartId);
      await lockCartRows(
        tx,
        data.cartId,
        ...(duplicate?.source.cartId ? [duplicate.source.cartId] : []),
      );
      await requireOpenCart(tx, data.cartId, actor);
      if (duplicate) {
        const replay = await lookupDraft(tx, duplicate.id);
        if (replay) {
          if (replay.status !== 'IN_CART' || replay.cart_id !== data.cartId) {
            throw new ConflictException(
              'The duplicated draft is no longer available',
            );
          }
          return toDraftRecord(replay);
        }
        await requireUnchangedDraft(tx, duplicate.source, actor);
      }
      return toDraftRecord(await insertDraft(tx, data, duplicate?.id));
    });
  }

  async claimGuestCart(
    userId: string,
    guestSessionId: string,
  ): Promise<ClaimGuestCartResponse> {
    const user = { userId };
    const guest = { guestSessionId };
    return this.prisma.$transaction(
      async (tx) => {
        // Guest draft writes of this session answer 409 CART_CLAIM_IN_PROGRESS until this commits.
        await lockGuestClaim(tx, guestSessionId);
        await lockCartOwner(tx, guest);
        await lockCartOwner(tx, user);
        const initial = await readActiveCart(tx, guest, new Date());
        if (!initial?.ring_design_drafts.length || initial.claimed_at) {
          // Nothing new to move: a repeat by the same user returns the stored result.
          const claimed = await tx.carts.findFirst({
            where: {
              guest_session_id: guestSessionId,
              claimed_at: { not: null },
            },
            orderBy: [{ claimed_at: 'desc' }, { id: 'desc' }],
            select: {
              claimed_by_user_id: true,
              claimed_into_cart_id: true,
              claimed_drafts_json: true,
            },
          });
          if (claimed) {
            if (
              claimed.claimed_by_user_id?.toLowerCase() !== userId.toLowerCase()
            )
              throw guestCartAlreadyClaimed();
            return storedClaimResult(claimed);
          }
        }
        const target = await openActiveCart(tx, user, new Date());
        const result: ClaimGuestCartResponse = {
          cartId: target.id,
          drafts: [],
          issues: [],
        };
        if (!initial?.ring_design_drafts.length) return result;

        await lockCartRows(tx, initial.id, target.id);
        await requireOpenCart(tx, target.id, user);
        const source = await readActiveCart(tx, guest, new Date());
        if (!source || source.id !== initial.id) return result;

        for (const row of source.ring_design_drafts) {
          const draft = toDraftRecord(row);
          if (draft.guestSessionId !== guestSessionId || draft.ownerUserId)
            continue;
          const selections = parseGemstoneSelections(draft.gemstoneConfigJson);
          let pricing: CartDraftPrice;
          try {
            assertCartMemoryAllowed(
              draft.personalizationPackage,
              draft.memoryEnabled,
            );
            pricing = await priceDraftAt(tx, draft, selections, new Date());
          } catch (error) {
            if (!(
              error instanceof BadRequestException ||
              error instanceof ConflictException ||
              error instanceof NotFoundException ||
              error instanceof UnprocessableEntityException
            )) {
              throw error;
            }
            result.issues.push({
              draftId: draft.id,
              code: 'DRAFT_REVALIDATION_FAILED',
              message: error.message,
            });
            continue;
          }

          const now = new Date();
          if (source.expires_at && source.expires_at <= now) {
            throw new ConflictException('The guest cart is no longer active');
          }
          await tx.ring_design_drafts.update({
            where: { id: draft.id, cart_id: source.id, status: 'IN_CART' },
            data: {
              cart_id: target.id,
              owner_user_id: userId,
              guest_session_id: null,
              gemstone_config_json: buildGemstoneConfigJson(
                selections,
                extractMaintenancePlan(draft.gemstoneConfigJson) ?? 'NONE',
                pricing.certifiedPriceVersionIds,
              ),
              estimated_price: pricing.total,
              currency: pricing.currency,
              estimated_price_at: now,
              updated_at: now,
            },
          });
          result.drafts.push({
            sourceDraftId: draft.id,
            draftId: draft.id,
            previousEstimatedPrice: draft.estimatedPrice,
            estimatedPrice: pricing.total,
            priceChanged: draft.estimatedPrice !== pricing.total,
          });
        }
        // The guest cart is now claimed: no more draft writes, repeats return this result.
        const claimedAt = new Date();
        await tx.carts.update({
          where: { id: source.id },
          data: {
            claimed_at: claimedAt,
            claimed_by_user_id: userId,
            claimed_into_cart_id: target.id,
            claimed_drafts_json: {
              drafts: result.drafts.map((draft) => ({ ...draft })),
              issues: result.issues.map((issue) => ({ ...issue })),
            },
            updated_at: claimedAt,
          },
        });
        return result;
      },
      { timeout: 20_000 },
    );
  }

  priceDraft(
    draft: CartDraftRecord,
    selections: GemstoneSelectionItem[],
  ): Promise<CartDraftPrice> {
    return priceDraftAt(this.prisma, draft, selections, new Date());
  }

  async findDesignCodeSource(
    codeHash: string,
  ): Promise<DesignCodeSource | undefined> {
    const row = await this.prisma.design_codes.findUnique({
      where: {
        code_hash: codeHash,
        status: 'ACTIVE',
        expires_at: { gt: new Date() },
      },
      include: {
        ring_design_drafts_design_codes_ring_design_draft_idToring_design_drafts:
          {
            include: { carts: true, template_variants: VARIANT_INCLUDE },
          },
      },
    });
    if (!row) return undefined;
    const draft = toDraftRecord(
      row.ring_design_drafts_design_codes_ring_design_draft_idToring_design_drafts,
    );
    if (
      draft.status !== 'IN_CART' ||
      draft.cartStatus !== 'ACTIVE' ||
      (draft.cartExpiresAt && draft.cartExpiresAt <= new Date())
    ) {
      return undefined;
    }
    return { draft, expiresAt: row.expires_at };
  }

  async findRedeemedDesignCodeDraft(
    codeHash: string,
    actor: CartActor,
  ): Promise<CartDraftRecord | undefined> {
    const code = await this.prisma.design_codes.findUnique({
      where: { code_hash: codeHash },
      select: { status: true, redeemed_into_draft_id: true },
    });
    if (code?.status !== 'USED' || !code.redeemed_into_draft_id) {
      return undefined;
    }
    const row = await this.prisma.ring_design_drafts.findFirst({
      where: {
        id: code.redeemed_into_draft_id,
        status: 'IN_CART',
        ...(actor.userId
          ? { owner_user_id: actor.userId }
          : { guest_session_id: actor.guestSessionId ?? null }),
        carts: { status: 'ACTIVE' },
      },
      include: { carts: true, template_variants: VARIANT_INCLUDE },
    });
    return row ? toDraftRecord(row) : undefined;
  }

  async redeemDesignCode(
    codeHash: string,
    source: CartDraftRecord,
    cart: CartRecord,
    actor: CartActor,
    selections: GemstoneSelectionItem[],
    expectedPrice?: number,
    expectedSourceRevision?: string,
  ): Promise<CartDraftRecord> {
    if (!source.cartId)
      throw new NotFoundException('Design code is unavailable');
    const sourceCartId = source.cartId;
    const sourceActor = {
      userId: source.ownerUserId,
      guestSessionId: source.guestSessionId,
    };
    return this.prisma.$transaction(async (tx) => {
      await guardGuestCartWrite(tx, actor, cart.id);
      await lockCartRows(tx, sourceCartId, cart.id);
      const lockedSource = await requireUnchangedDraft(tx, source, sourceActor);
      await requireOpenCart(tx, cart.id, actor);
      if (expectedSourceRevision) {
        // Recomputed from the row locked in this transaction, before anything is written.
        const current = computeDesignCodeSourceRevision(
          toDraftRecord(lockedSource),
        );
        if (expectedSourceRevision.toLowerCase() !== current) {
          throw new ConflictException(`DESIGN_CODE_CHANGED:${current}`);
        }
      }
      const code = await tx.design_codes.findUnique({
        where: {
          code_hash: codeHash,
          ring_design_draft_id: source.id,
          status: 'ACTIVE',
          expires_at: { gt: new Date() },
        },
        select: { id: true },
      });
      if (!code) throw new NotFoundException('Design code is unavailable');

      const price = await priceDraftAt(tx, source, selections, new Date());
      if (expectedPrice !== undefined && expectedPrice !== price.total) {
        // Thrown before the copy is inserted and before the code is marked
        // USED, so the transaction leaves the code ACTIVE.
        throw new ConflictException(`PRICE_CHANGED:${price.total}`);
      }
      const draft = await insertDraft(tx, {
        cartId: cart.id,
        ownerUserId: actor.userId,
        guestSessionId: actor.guestSessionId,
        templateVariantId: source.templateVariantId,
        targetSize: source.targetSize,
        personalizationPackage: source.personalizationPackage,
        memoryEnabled: false,
        gemstoneConfigJson: buildGemstoneConfigJson(
          selections,
          extractMaintenancePlan(source.gemstoneConfigJson) ?? 'NONE',
          price.certifiedPriceVersionIds,
        ),
        estimatedPrice: price.total,
        currency: price.currency,
      });
      const now = new Date();
      await requireOpenCart(tx, source.cartId, sourceActor);
      await requireOpenCart(tx, cart.id, actor);
      const used = await tx.design_codes.updateMany({
        where: { id: code.id, status: 'ACTIVE', expires_at: { gt: now } },
        data: {
          status: 'USED',
          redeemed_at: now,
          redeemed_into_draft_id: draft.id,
        },
      });
      if (used.count !== 1)
        throw new NotFoundException('Design code is unavailable');
      return toDraftRecord(draft);
    });
  }

  async updateDraft(
    draftId: string,
    data: UpdateCartDraftInput,
    actor: CartActor,
    cartId: string | undefined,
  ): Promise<CartDraftRecord> {
    if (!cartId) throw new ConflictException('The cart is no longer active');
    const row = await this.prisma.$transaction(async (tx) => {
      await guardGuestCartWrite(tx, actor, cartId);
      await lockCartRows(tx, cartId);
      await requireOpenCart(tx, cartId, actor);
      const current = await lookupDraft(tx, draftId);
      if (current?.cart_id !== cartId || current.status !== 'IN_CART') {
        throw new ConflictException('The draft is no longer in the cart');
      }
      return tx.ring_design_drafts.update({
        where: { id: draftId },
        data: {
          updated_at: new Date(),
          ...(data.templateVariantId !== undefined
            ? { template_variant_id: data.templateVariantId }
            : {}),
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
    });

    return toDraftRecord(row);
  }

  async deleteDraft(draft: CartDraftRecord, actor: CartActor): Promise<void> {
    if (!draft.cartId)
      throw new ConflictException('The cart is no longer active');
    const cartId = draft.cartId;
    await this.prisma.$transaction(async (tx) => {
      await guardGuestCartWrite(tx, actor, cartId);
      await lockCartRows(tx, cartId);
      await requireUnchangedDraft(tx, draft, actor);
      const linkedCode = await tx.design_codes.findFirst({
        where: {
          OR: [
            { ring_design_draft_id: draft.id },
            { redeemed_into_draft_id: draft.id },
          ],
        },
        select: { id: true },
      });
      if (!linkedCode) {
        await tx.ring_design_drafts.delete({ where: { id: draft.id } });
        return;
      }
      const now = new Date();
      await tx.design_codes.updateMany({
        where: { ring_design_draft_id: draft.id, status: 'ACTIVE' },
        data: { status: 'REVOKED', revoked_at: now },
      });
      await tx.ring_design_drafts.update({
        where: { id: draft.id },
        data: { status: 'REMOVED', cart_id: null, updated_at: now },
      });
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
    activeSource?: { actor: CartActor; draft: CartDraftRecord };
  }): Promise<DesignShareCodeRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      const draft = params.activeSource?.draft;
      if (draft?.cartId && params.activeSource) {
        await lockCartRows(tx, draft.cartId);
        await requireUnchangedDraft(tx, draft, params.activeSource.actor);
      }
      return tx.design_codes.create({
        data: {
          ring_design_draft_id: params.draftId,
          code_hash: params.codeHash,
          status: 'ACTIVE',
          expires_at: params.expiresAt,
        },
      });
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
    designCode = false,
  ): Promise<DesignShareCodeRecord | undefined> {
    const row = await this.prisma.design_codes.findFirst({
      where: {
        id: linkId,
        ring_design_draft_id: draftId,
        code_hash: designCode
          ? { startsWith: DESIGN_CODE_HASH_PREFIX }
          : { not: { startsWith: DESIGN_CODE_HASH_PREFIX } },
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
    await this.prisma.design_codes.updateMany({
      where: { id: linkId, status: 'ACTIVE' },
      data: {
        status: 'REVOKED',
        revoked_at: new Date(),
      },
    });
  }
}
