import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';

/** The Python worker of docs/api/personalization/processing-worker.md. Each call answers its `data`. */
@Injectable()
export class ProcessingWorker {
  constructor(private readonly config: ConfigService) {}

  async get(path: string, timeoutMs: number): Promise<unknown> {
    return dataOf(await this.send(path, timeoutMs));
  }

  /**
   * `refusals`: our code for each 422 a customer can do something about. It is thrown as a 400 that
   * the Gateway answers as 422. Every other failure is an error without the content of the answer.
   */
  async post(
    path: string,
    body: object,
    {
      timeoutMs,
      refusals,
    }: {
      readonly timeoutMs: number;
      readonly refusals: ReadonlyMap<unknown, string>;
    },
  ): Promise<unknown> {
    const response = await this.send(path, timeoutMs, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.status === 422) {
      const problem: unknown = await response.json();
      const code = isRecord(problem) ? refusals.get(problem.code) : undefined;
      if (code !== undefined) throw new BadRequestException(code);
      throw new WorkerFailure(422);
    }
    return dataOf(response);
  }

  private send(
    path: string,
    timeoutMs: number,
    {
      headers,
      ...init
    }: {
      method?: string;
      headers?: Record<string, string>;
      body?: string;
    } = {},
  ): Promise<Response> {
    const baseUrl = this.config.get<string>('commerce.processingWorkerUrl');
    const secret = this.config.get<string>('commerce.processingWorkerSecret');
    if (!baseUrl || !secret) return Promise.reject(new WorkerNotConfigured());
    return fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        ...headers,
        'X-Memora-Worker-Secret': secret,
        'X-Request-Id': randomUUID(),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  }
}

/** The worker wraps its answer like the Gateway: `{ statusCode, message, data }`. */
async function dataOf(response: Response): Promise<unknown> {
  if (!response.ok) {
    await response.body?.cancel();
    throw new WorkerFailure(response.status);
  }
  const body: unknown = await response.json();
  return isRecord(body) ? body.data : undefined;
}

class WorkerFailure extends Error {
  override readonly name = 'WorkerFailure';

  constructor(
    /** The HTTP status, where the log looks for a code. */
    readonly code: number,
  ) {
    super(`worker answered ${code}`);
  }
}

class WorkerNotConfigured extends Error {
  override readonly name = 'WorkerNotConfigured';

  constructor() {
    super('worker not configured');
  }
}

/** A text of an answer that is never empty. */
export function readText(value: unknown): string {
  if (typeof value !== 'string' || value === '') throw unexpectedAnswer();
  return value;
}

export function unexpectedAnswer(): Error {
  return new Error('worker answered something else');
}
