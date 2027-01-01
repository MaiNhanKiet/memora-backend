export const KNOWLEDGE_QUEUE = Symbol('KNOWLEDGE_QUEUE');

export interface KnowledgeQueue {
  /** False: QUEUE_REDIS_* is not set. */
  readonly available: boolean;
  /** One job per document at a time: with one waiting or running this does nothing. */
  add(documentId: string): Promise<void>;
}
