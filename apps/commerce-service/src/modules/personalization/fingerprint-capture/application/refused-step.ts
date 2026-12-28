import { isUUID } from 'class-validator';
import { PRINT_CAPTURE_REASONS } from '@app/contracts';
import { refusal } from '../../shared/application/engraving-errors';
import { CaptureRefusal } from '../domain/capture-refusal';

/** A step the session does not allow becomes the answer of the API. */
export async function asAnswer<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    throw error instanceof CaptureRefusal ? refusal(error.code) : error;
  }
}

export function requireSessionId(sessionId: string): string {
  if (!isUUID(sessionId)) {
    throw refusal(PRINT_CAPTURE_REASONS.SESSION_NOT_FOUND);
  }
  return sessionId.toLowerCase();
}
