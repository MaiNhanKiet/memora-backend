import type {
  KnowledgeObjectStoragePort,
  ObjectHead,
  PresignedUrl,
} from '../application/knowledge-object-storage.port';

/**
 * Used when EXPERIENCE_KNOWLEDGE_S3_* is not set. Every call fails, so the knowledge APIs
 * answer 503 instead of the service refusing to boot for its other features.
 */
export class UnconfiguredKnowledgeObjectStorageAdapter implements KnowledgeObjectStoragePort {
  presignPut(): Promise<PresignedUrl> {
    return Promise.reject(new Error('Knowledge storage is not configured'));
  }

  presignGet(): Promise<PresignedUrl> {
    return Promise.reject(new Error('Knowledge storage is not configured'));
  }

  headObject(): Promise<ObjectHead | undefined> {
    return Promise.reject(new Error('Knowledge storage is not configured'));
  }

  getObject(): Promise<Uint8Array | undefined> {
    return Promise.reject(new Error('Knowledge storage is not configured'));
  }

  deleteObject(): Promise<void> {
    return Promise.reject(new Error('Knowledge storage is not configured'));
  }
}
