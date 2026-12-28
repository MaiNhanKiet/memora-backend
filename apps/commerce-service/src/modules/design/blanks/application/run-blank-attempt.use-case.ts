import { setTimeout as sleep } from 'node:timers/promises';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { BLANK_FAILURES, type BlankFailureCode } from '@app/contracts';
import {
  AssetFiles,
  codeOf,
} from '../../../shared/experience-grpc/asset-files';
import {
  isGivenBack,
  isOverdue,
  nextStage,
  percentAt,
  type BlankGeneration,
} from '../domain/blank-generation';
import { blankRefusal, type BlankRefusal } from '../domain/blank-refusal';
import {
  AI_BLANKS,
  type AiBlanks,
  type BlankJob,
  type BlankTask,
} from './ai-blanks.port';
import { BLANK_DESIGNS, type BlankDesigns } from './blank-designs.port';
import { requireAi } from './blank-errors';
import { BLANK_GENERATIONS, type BlankGenerations } from './blank-stores.port';

const POLL_MS = 5000;
const LONGEST_PAUSE_MS = 60_000;
/** Longer than the request that orders a stage and the writes after it can take. */
const ORDER_LIMIT_MS = 2 * 60 * 1000;
const TASK_WRITES = 4;
/** The multi-view answer has three pictures; Meshy takes two to four of them. */
const VIEWS = { min: 2, max: 4 } as const;

/**
 * Moves an attempt one step on. Every step starts from what is stored, so it can stop anywhere and
 * go on in another process. A stage is ordered, and paid, at most once per attempt.
 */
@Injectable()
export class RunBlankAttemptUseCase {
  private readonly logger = new Logger(RunBlankAttemptUseCase.name);

  constructor(
    @Inject(AI_BLANKS) private readonly ai: AiBlanks | undefined,
    @Inject(BLANK_DESIGNS) private readonly designs: BlankDesigns,
    @Inject(BLANK_GENERATIONS) private readonly generations: BlankGenerations,
    private readonly assets: AssetFiles,
  ) {}

  /** The pause before the next step in milliseconds; undefined when the attempt has ended. */
  async step({ designId, attemptId }: BlankJob): Promise<number | undefined> {
    const attempt = await this.generations.find(designId);
    if (attempt?.id !== attemptId || attempt.state !== 'RUNNING') {
      return undefined;
    }
    if (await this.isInDesign(attempt)) return this.succeed(attempt);
    if (isOverdue(attempt, Date.now())) {
      return this.fail(attempt, BLANK_FAILURES.TIMED_OUT);
    }
    if (attempt.taskId !== undefined) {
      return this.follow(attempt, attempt.taskId);
    }
    if (attempt.orderedAt !== undefined) {
      const left = Date.parse(attempt.orderedAt) + ORDER_LIMIT_MS - Date.now();
      return left > 0 ? left : this.fail(attempt, BLANK_FAILURES.INTERRUPTED);
    }
    return this.order(attempt);
  }

  /** `cause`: for the log, never the text of the other side. */
  async fail(
    attempt: BlankGeneration,
    failure: BlankFailureCode,
    cause: string | number = '-',
  ): Promise<number | undefined> {
    const ended = await this.generations.save(
      { ...attempt, state: 'FAILED', failure, assetId: undefined },
      { giveBack: isGivenBack(failure) },
    );
    if (!ended) return POLL_MS;
    this.logger.warn(
      `Blank attempt ${attempt.id} ended at ${attempt.stage}: ${failure} (${cause})`,
    );
    if (attempt.assetId) await this.assets.discard([attempt.assetId]);
    return undefined;
  }

  private async order(attempt: BlankGeneration): Promise<number | undefined> {
    const { maker, files } = requireAi(this.ai);
    const found = await this.designs.find(attempt.customerId, attempt.designId);
    const refusal = found ? blankRefusal(found.design) : 'MISSING';
    if (refusal) return this.fail(attempt, failureOf(refusal));

    let images = attempt.images ?? [];
    if (attempt.stage === 'IMAGE' && attempt.referenceAssetId) {
      let reference: string | undefined;
      try {
        reference = await files.readReference(
          attempt.userId,
          attempt.referenceAssetId,
        );
      } catch (error: unknown) {
        return this.tryLater(attempt, error);
      }
      if (reference === undefined) {
        return this.fail(attempt, BLANK_FAILURES.REFERENCE_NOT_USABLE);
      }
      images = [reference];
    }

    const marked = await this.generations.save({
      ...attempt,
      orderedAt: new Date().toISOString(),
    });
    // Another process was faster.
    if (!marked) return POLL_MS;
    let taskId: string;
    try {
      taskId = await maker.order(marked.stage, marked.prompt, images);
    } catch (error: unknown) {
      return this.fail(marked, BLANK_FAILURES.PROVIDER_FAILED, codeOf(error));
    }
    await this.keepTask({ ...marked, taskId, misses: 0 });
    return POLL_MS;
  }

  /** The task is paid for: a short outage must not lose its id. */
  private async keepTask(attempt: BlankGeneration): Promise<void> {
    for (let write = 1; ; write += 1) {
      try {
        await this.generations.save(attempt);
        return;
      } catch (error: unknown) {
        if (write === TASK_WRITES) throw error;
        await sleep(500 * write);
      }
    }
  }

  private async follow(
    attempt: BlankGeneration,
    taskId: string,
  ): Promise<number | undefined> {
    let task: BlankTask;
    try {
      task = await requireAi(this.ai).maker.read(taskId);
    } catch (error: unknown) {
      return this.tryLater(attempt, error);
    }
    if (task.state === 'FAILED') {
      return this.fail(attempt, BLANK_FAILURES.PROVIDER_FAILED);
    }
    if (task.state === 'RUNNING') {
      const percent = percentAt(attempt, task.progress);
      if (percent !== attempt.percent || attempt.misses > 0) {
        await this.generations.save({ ...attempt, percent, misses: 0 });
      }
      return POLL_MS;
    }
    if (attempt.stage === 'MODEL') return this.finish(attempt, task.modelUrl);

    const isFirst = attempt.stage === 'IMAGE';
    const images = task.images.slice(0, isFirst ? 1 : VIEWS.max);
    if (images.length < (isFirst ? 1 : VIEWS.min)) {
      return this.fail(attempt, BLANK_FAILURES.PROVIDER_FAILED, 'no images');
    }
    await this.generations.save(
      nextStage(attempt, isFirst ? 'VIEWS' : 'MODEL', images),
    );
    return 0;
  }

  private async finish(
    attempt: BlankGeneration,
    modelUrl: string | undefined,
  ): Promise<number | undefined> {
    const { files } = requireAi(this.ai);
    let current = attempt;
    try {
      const file = modelUrl && (await files.downloadModel(modelUrl));
      if (!file) return await this.fail(attempt, BLANK_FAILURES.FILE_INVALID);

      const upload = await files.reserve(attempt.userId, file);
      const reserved = await this.generations.save({
        ...attempt,
        assetId: upload.assetId,
      });
      if (!reserved) {
        await this.assets.discard([upload.assetId]);
        return POLL_MS;
      }
      current = reserved;
      // Of an earlier try that did not get to the end.
      if (attempt.assetId) await this.assets.discard([attempt.assetId]);
      await files.store(upload, file);
    } catch (error: unknown) {
      return this.tryLater(current, error);
    }

    // Nobody ended the attempt while the file was on its way.
    const stored = await this.generations.save(current);
    if (!stored?.assetId) return POLL_MS;
    const refusal = await this.designs.addVersion(
      stored.customerId,
      stored.designId,
      {
        glbAssetId: stored.assetId,
        prompt: stored.prompt,
        userInput: stored.userInput,
        analysis: stored.analysis,
        referenceAssetId: stored.referenceAssetId,
      },
    );
    return refusal
      ? this.fail(stored, failureOf(refusal))
      : this.succeed(stored);
  }

  private async succeed(attempt: BlankGeneration): Promise<number | undefined> {
    const ended = await this.generations.save({
      ...attempt,
      state: 'SUCCEEDED',
      percent: 100,
    });
    return ended ? undefined : POLL_MS;
  }

  /** The process may stop after the design was changed and before the attempt was. */
  private async isInDesign({
    customerId,
    designId,
    assetId,
  }: BlankGeneration): Promise<boolean> {
    if (assetId === undefined) return false;
    const found = await this.designs.find(customerId, designId);
    return (
      found?.versions.some(({ glbAssetId }) => glbAssetId === assetId) ?? false
    );
  }

  private async tryLater(
    attempt: BlankGeneration,
    error: unknown,
  ): Promise<number> {
    this.logger.warn(
      `Blank attempt ${attempt.id} has no answer at ${attempt.stage} (${codeOf(error)})`,
    );
    const misses = attempt.misses + 1;
    await this.generations.save({ ...attempt, misses });
    return Math.min(POLL_MS * 2 ** misses, LONGEST_PAUSE_MS);
  }
}

function failureOf(refusal: BlankRefusal | 'MISSING'): BlankFailureCode {
  return refusal === 'MISSING'
    ? BLANK_FAILURES.DESIGN_DELETED
    : BLANK_FAILURES.DESIGN_CHANGED;
}
