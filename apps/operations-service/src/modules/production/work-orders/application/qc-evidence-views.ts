import type { ProductionQcEvidence } from '@app/contracts';
import type { ObjectStoragePort } from '../../../shared/object-storage/object-storage.port';
import type { StoredQcEvidence } from '../../final-qc/application/final-qc-evidence.use-case';

/** J-BE-08: QC photos are readable for 300 seconds, like the Manager's QC view. */
export const QC_EVIDENCE_URL_SECONDS = 300;

/**
 * J-BE-08: presigned read URLs for QC photos the jeweler may see. A storage failure omits the
 * photos (undefined) instead of failing the Work Order read; the notes stay available.
 */
export async function qcEvidenceViews(
  storage: Pick<ObjectStoragePort, 'presignGet'>,
  stored: readonly StoredQcEvidence[] | undefined,
): Promise<ProductionQcEvidence[] | undefined> {
  if (!stored?.length) return undefined;
  try {
    return await Promise.all(
      stored.map(async ({ evidenceId, key, contentType, sizeBytes }) => {
        const link = await storage.presignGet(key, {
          contentType,
          expiresInSeconds: QC_EVIDENCE_URL_SECONDS,
        });
        return {
          evidenceId,
          contentType,
          sizeBytes,
          url: link.url,
          expiresAt: link.expiresAt.toISOString(),
        };
      }),
    );
  } catch {
    return undefined;
  }
}
