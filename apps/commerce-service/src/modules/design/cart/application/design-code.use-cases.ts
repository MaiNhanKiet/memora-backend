import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateDesignShareLinkResponse,
  DesignCodeRequest,
  GemstoneSelectionItem,
  IssueDesignCodeRequest,
  PreviewDesignCodeResponse,
  RedeemDesignCodeResponse,
} from '@app/contracts';
import {
  extractMaintenancePlan,
  mapDraftItem,
  parseGemstoneSelections,
} from './cart.mapper';
import {
  CART_REPOSITORY,
  ensureActiveCart,
  type CartActor,
  type CartDraftRecord,
  type CartRepository,
} from './cart.repository';
import { computeDesignCodeSourceRevision } from './design-code-revision';
import { assertDraftOwnership, validateCartActor } from './cart.validation';

const DESIGN_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashDesignCode(code: string): string {
  return 'handoff:' + createHash('sha256').update(code).digest('hex');
}

async function getCodeSource(repository: CartRepository, code: string) {
  if (!/^DC-[a-f0-9]{32}$/.test(code)) {
    throw new NotFoundException('Design code is unavailable');
  }
  const hash = hashDesignCode(code);
  const source = await repository.findDesignCodeSource(hash);
  if (!source) throw new NotFoundException('Design code is unavailable');
  return { ...source, hash };
}

function chooseGemstones(
  draft: CartDraftRecord,
  replacements: readonly GemstoneSelectionItem[],
) {
  const saved = parseGemstoneSelections(draft.gemstoneConfigJson);
  const originalBySlot = new Map(saved.map((item) => [item.slotNumber, item]));
  const replacementBySlot = new Map<number, GemstoneSelectionItem>();
  for (const replacement of replacements) {
    const original = originalBySlot.get(replacement.slotNumber);
    if (
      !original?.certifiedGemstoneId ||
      replacementBySlot.has(replacement.slotNumber) ||
      replacement.gemstoneOptionId !== original.gemstoneOptionId ||
      !replacement.certifiedGemstoneId ||
      replacement.certifiedGemstoneId.toLowerCase() ===
        original.certifiedGemstoneId.toLowerCase()
    ) {
      throw new BadRequestException(
        'Select a different certified gemstone for a matching slot',
      );
    }
    replacementBySlot.set(replacement.slotNumber, replacement);
  }

  const requiredCertifiedSlots: number[] = [];
  const selections = saved.map(
    ({ slotNumber, gemstoneOptionId, certifiedGemstoneId }) => {
      const replacement = replacementBySlot.get(slotNumber);
      if (replacement) return replacement;
      if (certifiedGemstoneId) requiredCertifiedSlots.push(slotNumber);
      return { slotNumber, gemstoneOptionId };
    },
  );
  return { selections, requiredCertifiedSlots };
}

@Injectable()
export class IssueDesignCodeUseCase {
  constructor(
    @Inject(CART_REPOSITORY) private readonly repository: CartRepository,
  ) {}

  async execute(
    request: IssueDesignCodeRequest,
  ): Promise<CreateDesignShareLinkResponse> {
    const actor = validateCartActor(request.actor);
    const draft = await this.repository.findDraftById(request.draftId);
    if (!draft) throw new NotFoundException('Design draft is unavailable');
    assertDraftOwnership(draft, actor);
    const code = 'DC-' + randomBytes(16).toString('hex');
    const saved = await this.repository.createDesignShareCode({
      draftId: draft.id,
      codeHash: hashDesignCode(code),
      expiresAt: new Date(Date.now() + DESIGN_CODE_TTL_MS),
      activeSource: { actor, draft },
    });
    return {
      linkId: saved.id,
      code,
      shareUrl: '',
      status: saved.status,
      expiresAt: saved.expiresAt.toISOString(),
    };
  }
}

@Injectable()
export class PreviewDesignCodeUseCase {
  constructor(
    @Inject(CART_REPOSITORY) private readonly repository: CartRepository,
  ) {}

  async execute(
    request: DesignCodeRequest,
  ): Promise<PreviewDesignCodeResponse> {
    validateCartActor(request.actor);
    const { draft, expiresAt } = await getCodeSource(
      this.repository,
      request.code,
    );
    const { selections, requiredCertifiedSlots } = chooseGemstones(
      draft,
      request.gemstoneSelections ?? [],
    );
    const price = requiredCertifiedSlots.length
      ? undefined
      : await this.repository.priceDraft(draft, selections);
    return {
      templateVariantId: draft.templateVariantId,
      targetSize: draft.targetSize,
      personalizationPackage: draft.personalizationPackage,
      maintenancePlan: extractMaintenancePlan(draft.gemstoneConfigJson),
      gemstoneSelections: selections,
      requiredCertifiedSlots,
      estimatedPrice: price?.total,
      currency: price?.currency ?? 'VND',
      expiresAt: expiresAt.toISOString(),
      sourceRevision: computeDesignCodeSourceRevision(draft),
    };
  }
}

@Injectable()
export class RedeemDesignCodeUseCase {
  constructor(
    @Inject(CART_REPOSITORY) private readonly repository: CartRepository,
  ) {}

  async execute(request: DesignCodeRequest): Promise<RedeemDesignCodeResponse> {
    const actor = validateCartActor(request.actor);
    const replay = await this.findReplay(actor, request.code);
    if (replay) return replay;
    let source: Awaited<ReturnType<typeof getCodeSource>>;
    try {
      source = await getCodeSource(this.repository, request.code);
    } catch (error) {
      // A concurrent redeem by the same owner may have just used the code.
      const raced =
        error instanceof NotFoundException &&
        (await this.findReplay(actor, request.code));
      if (raced) return raced;
      throw error;
    }
    const { draft, hash } = source;
    const { selections, requiredCertifiedSlots } = chooseGemstones(
      draft,
      request.gemstoneSelections ?? [],
    );
    if (requiredCertifiedSlots.length) {
      throw new ConflictException(
        'Select a certified gemstone before copying this design',
      );
    }
    if (request.expectedSourceRevision) {
      const current = computeDesignCodeSourceRevision(draft);
      if (request.expectedSourceRevision.toLowerCase() !== current) {
        throw new ConflictException(`DESIGN_CODE_CHANGED:${current}`);
      }
    }
    const cart = await ensureActiveCart(this.repository, actor);
    let created: CartDraftRecord;
    try {
      created = await this.repository.redeemDesignCode(
        hash,
        draft,
        cart,
        actor,
        selections,
        request.previewEstimatedPrice,
        request.expectedSourceRevision,
      );
    } catch (error) {
      const raced =
        error instanceof NotFoundException &&
        (await this.findReplay(actor, request.code));
      if (raced) return raced;
      throw error;
    }
    return this.toResponse(created, request.previewEstimatedPrice);
  }

  /** A code already USED by this owner returns the draft it created instead of an error. */
  private async findReplay(
    actor: CartActor,
    code: string,
  ): Promise<RedeemDesignCodeResponse | undefined> {
    if (!/^DC-[a-f0-9]{32}$/.test(code)) return undefined;
    const existing = await this.repository.findRedeemedDesignCodeDraft(
      hashDesignCode(code),
      actor,
    );
    return existing ? this.toResponse(existing, undefined) : undefined;
  }

  private toResponse(
    created: CartDraftRecord,
    previewEstimatedPrice: number | undefined,
  ): RedeemDesignCodeResponse {
    return {
      draft: mapDraftItem(created),
      estimatedPrice: created.estimatedPrice,
      currency: created.currency,
      priceChanged: false,
      previousEstimatedPrice: previewEstimatedPrice,
    };
  }
}
