import {
  LightragRequestError,
  type IndexDocumentInput,
  type IndexDocumentResult,
  type LightragDocumentsPort,
} from '../application/lightrag-documents.port';
import { LIGHTRAG_REMOVE_TIMEOUT_MS } from '../knowledge-indexing.constants';

export interface HttpLightragSettings {
  /** Base URL without a trailing slash. */
  readonly baseUrl: string;
  /** Sent as X-Memora-Lightrag-Secret. Never logged. */
  readonly secret: string;
  readonly indexTimeoutMs: number;
}

const ERROR_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const SECRET_HEADER = 'X-Memora-Lightrag-Secret';

/**
 * HTTP client of the memora-lightrag documents API. Success envelope `{statusCode, message,
 * data}`; error `{statusCode, code, message, path, timestamp}`. Only the error `code` is
 * kept: the message and the request body (document title, keys) never reach a log or the
 * database.
 */
export class HttpLightragDocumentsAdapter implements LightragDocumentsPort {
  constructor(private readonly settings: HttpLightragSettings) {}

  async indexDocument(input: IndexDocumentInput): Promise<IndexDocumentResult> {
    const response = await this.send(
      'POST',
      '/v1/documents/index',
      {
        docId: input.docId,
        sourceKey: input.sourceKey,
        contentType: input.contentType,
        title: input.title,
        documentType: input.documentType,
      },
      this.settings.indexTimeoutMs,
    );
    const body = await readJson(response);
    const data = isRecord(body) && isRecord(body.data) ? body.data : undefined;
    const workspace =
      data !== undefined && typeof data.workspace === 'string'
        ? data.workspace
        : undefined;
    return { workspace };
  }

  async removeDocument(docId: string): Promise<void> {
    await this.send(
      'DELETE',
      `/v1/documents/${encodeURIComponent(docId)}`,
      undefined,
      Math.min(this.settings.indexTimeoutMs, LIGHTRAG_REMOVE_TIMEOUT_MS),
      [404],
    );
  }

  /** Returns the response for 2xx (or an accepted status); throws a classified error otherwise. */
  private async send(
    method: 'POST' | 'DELETE',
    path: string,
    body: unknown,
    timeoutMs: number,
    acceptStatuses: readonly number[] = [],
  ): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`${this.settings.baseUrl}${path}`, {
        method,
        headers: {
          [SECRET_HEADER]: this.settings.secret,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error: unknown) {
      throw new LightragRequestError(
        isTimeout(error) ? 'LIGHTRAG_TIMEOUT' : 'LIGHTRAG_UNAVAILABLE',
        true,
      );
    }
    if (response.ok || acceptStatuses.includes(response.status)) {
      return response;
    }
    throw await classify(response);
  }
}

/**
 * 5xx and 429 are retryable; 401 and 403 mean a wrong secret (a configuration error, not
 * transient); any other 4xx is a permanent rejection of this document.
 */
async function classify(response: Response): Promise<LightragRequestError> {
  const body = await readJson(response).catch(() => undefined);
  const code =
    isRecord(body) &&
    typeof body.code === 'string' &&
    ERROR_CODE.test(body.code)
      ? body.code
      : undefined;
  const status = response.status;
  if (status >= 500 || status === 429) {
    return new LightragRequestError(code ?? 'LIGHTRAG_UNAVAILABLE', true);
  }
  if (status === 401 || status === 403) {
    return new LightragRequestError(code ?? 'LIGHTRAG_UNAUTHORIZED', false);
  }
  return new LightragRequestError(code ?? 'LIGHTRAG_REJECTED', false);
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new LightragRequestError('LIGHTRAG_BAD_RESPONSE', true);
  }
}

function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
