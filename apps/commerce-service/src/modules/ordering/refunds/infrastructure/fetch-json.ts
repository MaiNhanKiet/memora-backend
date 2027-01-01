import { isRecord } from '@app/common';

/** Throws for everything but a JSON object with HTTP 2xx. */
export async function fetchJson(
  url: string,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const answer: unknown = await response.json();
  if (!isRecord(answer)) throw new Error('No object');
  return answer;
}
