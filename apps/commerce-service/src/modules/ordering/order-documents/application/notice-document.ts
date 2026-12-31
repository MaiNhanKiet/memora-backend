import type { EnqueueNotificationRequest } from '@app/contracts';
import type { StoredDocument } from './order-documents.ports';

/** The notice of a payment names its document, and the email brings the file. */
export function withDocument(
  notice: EnqueueNotificationRequest,
  document: Pick<StoredDocument, 'type' | 'assetId'> | undefined,
): EnqueueNotificationRequest {
  if (!document) return notice;
  return {
    ...notice,
    variables: { ...notice.variables, document: document.type },
    attachmentAssetId: document.assetId,
  };
}
