import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  BLANK_FAILURES,
  BLANK_REASONS,
  type BlankGenerationRequest,
  type BlankGeneration as WireGeneration,
  type DesignRequest,
} from '@app/contracts';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import {
  requireSignedInCustomer,
  type SignedInCustomer,
} from '../../../shared/signed-in-customer';
import { vietnamDate } from '../../shared/domain/vietnam-day';
import {
  firstStage,
  isOverdue,
  type BlankGeneration,
} from '../domain/blank-generation';
import { blankRefusal } from '../domain/blank-refusal';
import { readyPrompt, userInput } from '../domain/shape-talk';
import { AI_BLANKS, type AiBlanks } from './ai-blanks.port';
import { BLANK_DESIGNS, type BlankDesigns } from './blank-designs.port';
import {
  designRefused,
  failureMessage,
  outage,
  refused,
  requireAi,
} from './blank-errors';
import { requireDesign } from './blank-lookup';
import {
  BLANK_GENERATIONS,
  SHAPE_TALKS,
  type BlankGenerations,
  type ShapeTalks,
} from './blank-stores.port';
import { RunBlankAttemptUseCase } from './run-blank-attempt.use-case';

/** After it nobody works on an overdue attempt any more, so a request may end it. */
const OVERDUE_GRACE_MS = 5 * 60 * 1000;

@Injectable()
export class BlankGenerationUseCases {
  private readonly logger = new Logger(BlankGenerationUseCases.name);

  constructor(
    @Inject(AI_BLANKS) private readonly ai: AiBlanks | undefined,
    @Inject(BLANK_DESIGNS) private readonly designs: BlankDesigns,
    @Inject(SHAPE_TALKS) private readonly talks: ShapeTalks,
    @Inject(BLANK_GENERATIONS) private readonly generations: BlankGenerations,
    private readonly settings: PlatformSettings,
    private readonly runner: RunBlankAttemptUseCase,
  ) {}

  async start(request: BlankGenerationRequest): Promise<WireGeneration> {
    const customer = requireSignedInCustomer(request.actor);
    const ai = requireAi(this.ai);
    const { customerId } = customer;
    const designId = request.designId.toLowerCase();
    // Read before the versions: when this attempt ends in between, `start` sees another one.
    const last = await this.last(designId);
    const { design, versions } = await requireDesign(
      this.designs,
      customerId,
      designId,
    );
    if (last?.state === 'RUNNING') return this.resume(ai, last);
    const refusal = blankRefusal(design);
    if (refusal) throw designRefused(refusal);

    const talk = await this.talks.find(designId);
    const prompt = readyPrompt(talk);
    if (!talk || !prompt) throw refused(BLANK_REASONS.NOT_READY);
    const [designLimit, dailyLimit] = await Promise.all([
      this.settings.get('ai_generation_design_limit'),
      this.settings.get('ai_generation_daily_limit'),
    ]);
    if (versions.length >= designLimit) {
      throw refused(BLANK_REASONS.DESIGN_LIMIT_REACHED);
    }
    const referenceAssetId = await this.readReferenceId(
      ai,
      customer,
      request.referenceAssetId,
    );

    const now = new Date();
    const id = randomUUID();
    const attempt = await this.generations.start(
      firstStage({
        id,
        designId,
        customerId,
        userId: customer.userId,
        day: vietnamDate(now),
        startedAt: now.toISOString(),
        prompt,
        userInput: userInput(talk),
        analysis: talk.analysis.spec,
        referenceAssetId,
      }),
      last?.rev,
      dailyLimit,
    );
    if (attempt === 'DAILY_LIMIT') {
      throw refused(BLANK_REASONS.DAILY_LIMIT_REACHED);
    }
    if (attempt.id !== id) return this.resume(ai, attempt);
    try {
      await ai.queue.add({ designId, attemptId: id });
    } catch (error: unknown) {
      await this.runner.fail(
        attempt,
        BLANK_FAILURES.INTERRUPTED,
        codeOf(error),
      );
      throw outage(BLANK_REASONS.TRY_AGAIN);
    }
    return toWire(attempt);
  }

  async get({ actor, designId }: DesignRequest): Promise<WireGeneration> {
    const { customerId } = requireSignedInCustomer(actor);
    requireAi(this.ai);
    const { design } = await requireDesign(this.designs, customerId, designId);
    const last = await this.last(design.id);
    if (!last) {
      throw new NotFoundException(BLANK_REASONS.GENERATION_NOT_FOUND);
    }
    return toWire(last);
  }

  private async last(designId: string): Promise<BlankGeneration | undefined> {
    const attempt = await this.generations.find(designId);
    if (
      attempt?.state !== 'RUNNING' ||
      !isOverdue(attempt, Date.now(), OVERDUE_GRACE_MS)
    ) {
      return attempt;
    }
    await this.runner.step({ designId, attemptId: attempt.id });
    return this.generations.find(designId);
  }

  /** The same attempt again. Its job is added once more in case the queue lost it. */
  private async resume(
    { queue }: AiBlanks,
    attempt: BlankGeneration,
  ): Promise<WireGeneration> {
    if (attempt.state === 'RUNNING') {
      await queue
        .add({ designId: attempt.designId, attemptId: attempt.id })
        .catch((error: unknown) =>
          this.logger.warn(
            `Blank attempt ${attempt.id} was not queued again (${codeOf(error)})`,
          ),
        );
    }
    return toWire(attempt);
  }

  private async readReferenceId(
    { files }: AiBlanks,
    { userId }: SignedInCustomer,
    assetId: string | undefined,
  ): Promise<string | undefined> {
    if (!assetId) return undefined;
    let isUsable: boolean;
    try {
      isUsable = await files.isReference(userId, assetId);
    } catch (error: unknown) {
      this.logger.warn(`The reference was not checked (${codeOf(error)})`);
      throw outage(BLANK_REASONS.TRY_AGAIN);
    }
    if (!isUsable) throw refused(BLANK_REASONS.REFERENCE_NOT_USABLE);
    return assetId.toLowerCase();
  }
}

function toWire({
  state,
  stage,
  percent,
  failure,
}: BlankGeneration): WireGeneration {
  return {
    state,
    stage,
    percent,
    error: failure && { code: failure, message: failureMessage(failure) },
  };
}
