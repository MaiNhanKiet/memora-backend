export type KnowledgeJobKind = 'INDEX' | 'REMOVE';

/** Job data: ids only, never document text. `seq` is the document's `requestSeq`. */
export interface KnowledgeIndexJob {
  readonly kind: KnowledgeJobKind;
  readonly documentId: string;
  readonly seq: number;
}

/** `index-{documentId}-{seq}` / `remove-{documentId}-{seq}` (BullMQ refuses a colon). */
export function knowledgeJobId(job: KnowledgeIndexJob): string {
  const prefix = job.kind === 'INDEX' ? 'index' : 'remove';
  return `${prefix}-${job.documentId}-${job.seq}`;
}

/** Producer side of KNOW-INT. Enqueue happens after the database commit. */
export interface KnowledgeIndexQueuePort {
  /** False when QUEUE_REDIS_* is not configured: activation answers 503 before any change. */
  readonly available: boolean;
  enqueue(job: KnowledgeIndexJob): Promise<void>;
}

export const KNOWLEDGE_INDEX_QUEUE_PORT = Symbol('KNOWLEDGE_INDEX_QUEUE_PORT');
