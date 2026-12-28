import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DelayedError, Worker, type Job } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import { createMemoraWorkerOptions } from '@app/queue';
import {
  AI_BLANKS,
  type AiBlanks,
  type BlankJob,
} from '../application/ai-blanks.port';
import { RunBlankAttemptUseCase } from '../application/run-blank-attempt.use-case';
import { BLANK_QUEUE } from './bullmq-blank-queue';

/** A step holds a file of 25 MB at most. */
const CONCURRENCY = 4;
/** Restarts of the service one attempt lives through. */
const MAX_STALLED = 10;

/** One job per attempt. Between two steps it waits in Redis, so it goes on after a restart. */
@Injectable()
export class BlankWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BlankWorker.name);
  private worker: Worker<BlankJob> | undefined;

  constructor(
    @Inject(AI_BLANKS) private readonly ai: AiBlanks | undefined,
    private readonly config: ConfigService,
    private readonly runner: RunBlankAttemptUseCase,
  ) {}

  onModuleInit(): void {
    if (!this.ai) return;
    this.worker = new Worker<BlankJob>(
      BLANK_QUEUE,
      (job, token) => this.handle(job, token),
      {
        ...createMemoraWorkerOptions({
          ...this.config.getOrThrow<QueueRedisEnv>('queueRedis'),
          role: 'worker',
          workerConcurrency: CONCURRENCY,
        }),
        maxStalledCount: MAX_STALLED,
      },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        `A step of blank attempt ${job?.id ?? 'unknown'} failed (${error.name})`,
      ),
    );
    this.worker.on('error', (error) =>
      this.logger.error(`Blank worker error (${error.name})`),
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.ai?.queue.close();
  }

  /** Public for tests. */
  async handle(
    job: Pick<Job<BlankJob>, 'data' | 'moveToDelayed'>,
    token?: string,
  ): Promise<void> {
    const pauseMs = await this.runner.step(job.data);
    if (pauseMs === undefined) return;
    await job.moveToDelayed(Date.now() + pauseMs, token);
    throw new DelayedError();
  }
}
