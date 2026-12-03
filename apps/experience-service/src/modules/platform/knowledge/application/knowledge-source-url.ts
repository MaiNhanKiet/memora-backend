import { contentTypeOfObjectKey } from './knowledge-content';
import type { KnowledgeObjectStoragePort } from './knowledge-object-storage.port';

/**
 * Presigned GET of the source file. The URL is a credential: it goes to the caller once and
 * is never logged. Rejects when storage fails; the caller decides whether that is fatal.
 */
export async function presignKnowledgeSource(
  storage: KnowledgeObjectStoragePort,
  objectKey: string,
  expiresInSeconds: number,
): Promise<string> {
  const presigned = await storage.presignGet(objectKey, {
    expiresInSeconds,
    contentType: contentTypeOfObjectKey(objectKey),
  });
  return presigned.url;
}
