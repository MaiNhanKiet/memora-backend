import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  ReasonedException,
  type ParsedVerifiedActor,
} from '@app/common';
import {
  CART_LIMITS,
  CART_REASONS,
  DESIGN_REASONS,
  type Cart,
  type CartCheckRequest,
  type CartClaimRequest,
  type CartItemAddRequest,
  type CartItemRemoveRequest,
  type CartItemUpdateRequest,
  type CartRequest,
  type CartRing,
  type VerifiedActor,
} from '@app/contracts';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import {
  isDesigned,
  isSameRing,
  takesMoreOf,
  type CartLine,
  type ChosenRing,
  type PresetLine,
} from '../../../shared/cart-rings/cart-line';
import { checkLines } from '../../../shared/cart-rings/check-lines';
import {
  CART_MARKET,
  type CartMarketReader,
} from '../../../shared/cart-rings/cart-market.port';
import { toCart } from './cart-view';
import {
  CUSTOMER_CARTS,
  GUEST_CARTS,
  type CartStore,
  type CustomerCarts,
  type GuestCarts,
} from './cart.store';

/** The cart of one owner, wherever it is kept. */
interface OwnedCart {
  readonly store: CartStore;
  readonly ownerId: string;
}

@Injectable()
export class CartUseCases {
  constructor(
    @Inject(CUSTOMER_CARTS) private readonly customerCarts: CustomerCarts,
    @Inject(GUEST_CARTS) private readonly guestCarts: GuestCarts,
    @Inject(CART_MARKET) private readonly market: CartMarketReader,
  ) {}

  async get({ actor }: CartRequest): Promise<Cart> {
    const { store, ownerId } = this.cartOf(actor);
    return this.answer(ownerId, await store.list(ownerId));
  }

  async add(request: CartItemAddRequest): Promise<Cart> {
    const { actor, ring, designId } = request;
    if (!ring === !designId) {
      throw new BadRequestException('Exactly one of ring and design id');
    }
    const quantity =
      request.quantity === undefined
        ? undefined
        : requireQuantity(request.quantity);
    return designId
      ? this.addDesign(actor, designId, quantity)
      : this.addRing(actor, toSelection(ring), quantity ?? 1);
  }

  async update(request: CartItemUpdateRequest): Promise<Cart> {
    const { store, ownerId } = this.cartOf(request.actor);
    // `null` is what an absent optional message can be on the wire.
    const ring = request.ring ? toSelection(request.ring) : undefined;
    const quantity =
      request.quantity === undefined
        ? undefined
        : requireQuantity(request.quantity);
    if (ring === undefined && quantity === undefined) {
      throw new BadRequestException(CART_REASONS.NOTHING_TO_CHANGE);
    }
    const lines = await store.list(ownerId);
    const current = requireLine(lines, request.itemId);
    if (ring && isDesigned(current)) {
      throw new PreconditionFailedException(CART_REASONS.EDIT_DESIGN);
    }
    const line: CartLine = {
      ...current,
      ...ring,
      quantity: quantity ?? current.quantity,
      updatedAt: new Date(),
    };
    const next = lines.map((item) => (item === current ? line : item));
    const save = () => store.replace(ownerId, line, current.updatedAt);
    // Fewer of the same ring is always allowed: it is how a customer solves a shortage.
    const isReduction =
      isSameRing(line, current) && line.quantity <= current.quantity;
    if (!isReduction) return this.save(ownerId, next, line, save);
    requireSaved(await save());
    return this.answer(ownerId, next);
  }

  async remove({ actor, itemId }: CartItemRemoveRequest): Promise<Cart> {
    const { store, ownerId } = this.cartOf(actor);
    if (!isUUID(itemId) || !(await store.remove(ownerId, itemId))) {
      throw new NotFoundException(CART_REASONS.ITEM_NOT_FOUND);
    }
    return this.answer(ownerId, await store.list(ownerId));
  }

  async check({ actor, itemIds = [] }: CartCheckRequest): Promise<Cart> {
    const { store, ownerId } = this.cartOf(actor);
    const lines = await store.list(ownerId);
    const chosen = new Set(itemIds.map((id) => requireLine(lines, id)));
    return this.answer(
      ownerId,
      lines.filter((line) => chosen.has(line)),
    );
  }

  async claim({ actor, guestSessionId }: CartClaimRequest): Promise<Cart> {
    if (!isUUID(guestSessionId)) {
      throw new BadRequestException('Invalid guest session id');
    }
    const customerId = requireCustomer(parseVerifiedActor(actor));
    const lines = await this.guestCarts.take(guestSessionId);
    if (lines.length > 0) {
      try {
        await this.customerCarts.addAll(customerId, lines);
      } catch (error: unknown) {
        await this.guestCarts.putBack(guestSessionId, lines);
        throw error;
      }
    }
    return this.answer(customerId, await this.customerCarts.list(customerId));
  }

  private async addRing(
    actor: VerifiedActor,
    ring: ChosenRing,
    quantity: number,
  ): Promise<Cart> {
    const { store, ownerId } = this.cartOf(actor);
    const lines = await store.list(ownerId);
    const now = new Date();
    const same = lines.find((line) => takesMoreOf(line, ring));
    if (same) {
      const line = {
        ...same,
        quantity: same.quantity + quantity,
        updatedAt: now,
      };
      requireWithin(line.quantity, CART_LIMITS.QUANTITY);
      const next = lines.map((item) => (item === same ? line : item));
      return this.save(ownerId, next, line, () =>
        store.replace(ownerId, line, same.updatedAt),
      );
    }

    requireWithin(lines.length + 1, CART_LIMITS.ITEMS);
    const line: PresetLine = {
      ...ring,
      id: randomUUID(),
      quantity,
      createdAt: now,
      updatedAt: now,
    };
    return this.save(ownerId, [...lines, line], line, async () => {
      await store.insert(ownerId, line);
      return true;
    });
  }

  private async addDesign(
    actor: VerifiedActor,
    designId: string,
    quantity: number | undefined,
  ): Promise<Cart> {
    const { customerId } = requireSignedInCustomer(actor);
    const design = isUUID(designId)
      ? await this.customerCarts.findDesign(customerId, designId.toLowerCase())
      : undefined;
    if (!design) throw new NotFoundException(DESIGN_REASONS.NOT_FOUND);
    if (design.status === 'ORDERED') {
      throw new ConflictException(DESIGN_REASONS.ORDERED);
    }
    const lines = await this.customerCarts.list(customerId);
    if (design.status === 'IN_CART') return this.answer(customerId, lines);
    if (!design.line) {
      throw new PreconditionFailedException(CART_REASONS.QUOTE_REQUIRED);
    }

    requireWithin(lines.length + 1, CART_LIMITS.ITEMS);
    const { line: draft } = design;
    const line: PresetLine = {
      ...draft,
      quantity: quantity ?? draft.quantity,
      updatedAt: new Date(),
    };
    return this.save(customerId, inCartOrder([...lines, line]), line, () =>
      this.customerCarts.takeIn(customerId, line, draft.updatedAt),
    );
  }

  private cartOf(actor: VerifiedActor): OwnedCart {
    const parsed = parseVerifiedActor(actor);
    return parsed.kind === 'GUEST_SESSION'
      ? { store: this.guestCarts, ownerId: parsed.guestSessionId }
      : { store: this.customerCarts, ownerId: requireCustomer(parsed) };
  }

  private async answer(
    ownerId: string,
    lines: readonly CartLine[],
  ): Promise<Cart> {
    const { cart, links } = await this.inspect(ownerId, lines);
    await this.market.attachUrls(links);
    return cart;
  }

  /** Saves the changed line only when it can be ordered together with the rest of the cart. */
  private async save(
    ownerId: string,
    lines: readonly CartLine[],
    changed: CartLine,
    write: () => Promise<boolean>,
  ): Promise<Cart> {
    const { checked, cart, links } = await this.inspect(ownerId, lines);
    const issues = checked.find(({ line }) => line === changed)?.issues ?? [];
    if (issues.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        CART_REASONS.ITEM_NOT_AVAILABLE,
        issues,
      );
    }
    requireSaved(await write());
    await this.market.attachUrls(links);
    return cart;
  }

  private async inspect(ownerId: string, lines: readonly CartLine[]) {
    const catalog = await this.market.read(ownerId, lines);
    const checked = checkLines(lines, catalog);
    const links = new AssetLinks();
    return { checked, cart: toCart(checked, catalog, links), links: links.all };
  }
}

/** The `users.id` of a customer or a verified guest. Staff have no cart. */
function requireCustomer(actor: ParsedVerifiedActor): string {
  if (actor.kind === 'GUEST_SESSION' || !actor.customerIdentityId) {
    throw new ForbiddenException(CART_REASONS.CUSTOMER_ONLY);
  }
  return actor.customerIdentityId;
}

/** As a store lists them: a design may be older than what is already in the cart. */
function inCartOrder(lines: readonly CartLine[]): CartLine[] {
  return [...lines].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

function requireLine(lines: readonly CartLine[], id: string): CartLine {
  const line = lines.find((item) => item.id === id.toLowerCase());
  if (!line) throw new NotFoundException(CART_REASONS.ITEM_NOT_FOUND);
  return line;
}

function requireSaved(saved: boolean): void {
  if (!saved) throw new ConflictException(CART_REASONS.ITEM_CHANGED);
}

function requireWithin(count: number, limit: number): void {
  if (count > limit) {
    throw new ConflictException(CART_REASONS.LIMIT_REACHED);
  }
}

function requireQuantity(quantity: number): number {
  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > CART_LIMITS.QUANTITY
  ) {
    throw new BadRequestException('Invalid quantity');
  }
  return quantity;
}

/** Empty lists are not sent over gRPC. */
function toSelection(ring: CartRing | undefined): ChosenRing {
  const stones = ring?.stones ?? [];
  const isValid =
    isUUID(ring?.ringVariantId) &&
    stones.length <= CART_LIMITS.STONES &&
    stones.every(
      ({ positionCode, gemstoneId, quantity }) =>
        positionCode &&
        isUUID(gemstoneId) &&
        Number.isInteger(quantity) &&
        quantity > 0 &&
        quantity <= CART_LIMITS.STONE_QUANTITY,
    );
  if (!ring || !isValid) throw new BadRequestException('Invalid ring');
  return {
    ringVariantId: ring.ringVariantId.toLowerCase(),
    stones: stones.map(({ positionCode, gemstoneId, quantity }) => ({
      positionCode,
      gemstoneId: gemstoneId.toLowerCase(),
      quantity,
    })),
  };
}
