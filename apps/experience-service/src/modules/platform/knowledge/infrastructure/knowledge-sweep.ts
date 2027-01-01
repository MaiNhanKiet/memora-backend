import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
} from '../application/knowledge-document.repository';
import {
  KNOWLEDGE_QUEUE,
  type KnowledgeQueue,
} from '../application/knowledge-queue.port';

const TICK_MS = 60_000;
/** Younger work has just been queued. */
const MIN_AGE_MS = 30_000;
const BATCH = 100;

/**
 * Every minute: queues again what a crash or an outage left, PROCESSING without a job and an INACTIVE
 * or FAILED document that is still in the index. A document that has a job keeps that one.
 */
@Injectable()
export class KnowledgeSweep implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KnowledgeSweep.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    @Inject(KNOWLEDGE_QUEUE) private readonly queue: KnowledgeQueue,
  ) {}

  onModuleInit(): void {
    if (!this.queue.available) return;
    this.timer = setInterval(() => {
      this.running ??= this.tick().finally(() => (this.running = undefined));
    }, TICK_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  async run(now = new Date()): Promise<void> {
    const before = new Date(now.getTime() - MIN_AGE_MS);
    for (const id of await this.documents.unfinished(before, BATCH)) {
      await this.queue.add(id);
    }
  }

  private async tick(): Promise<void> {
    try {
      await this.run();
    } catch (error: unknown) {
      this.logger.warn(
        `The sweep of the documents failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
    }
  }
}
