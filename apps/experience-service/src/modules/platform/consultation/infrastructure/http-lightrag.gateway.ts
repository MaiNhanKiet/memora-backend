import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_LIGHTRAG_ANALYZE_TIMEOUT_MS } from '@app/config';
import {
  LightragError,
  LightragGateway,
  type AnalyzeInput,
  type AnalyzeOutput,
  type QueryInput,
  type QueryOutput,
} from '../application/consultation.ports';
import { parseAnalyzeData, parseQueryData } from './lightrag-response.parser';

const SECRET_HEADER = 'X-Memora-Lightrag-Secret';

interface Endpoint {
  baseUrl: string;
  secret: string;
}

/**
 * HTTP client of the Python memora-lightrag service. Responses use the envelope
 * `{ statusCode, message, data }`. Bodies, secrets and raw context are never logged.
 */
@Injectable()
export class HttpLightragGateway extends LightragGateway {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async analyze(input: AnalyzeInput): Promise<AnalyzeOutput> {
    const timeoutMs =
      this.config.get<number>('experience.lightragAnalyzeTimeoutMs') ??
      DEFAULT_LIGHTRAG_ANALYZE_TIMEOUT_MS;
    const data = await this.post(
      '/v1/analyze',
      {
        message: input.message,
        history: input.history,
        profile: input.profile,
        language: input.language,
        ...(input.catalog === undefined ? {} : { catalog: input.catalog }),
      },
      timeoutMs,
    );
    return parseAnalyzeData(data);
  }

  async query(input: QueryInput): Promise<QueryOutput> {
    const hasProfile = Object.keys(input.needProfile).length > 0;
    const data = await this.post(
      '/v1/query',
      {
        question: input.question,
        history: input.history,
        productCandidates: [],
        language: input.language,
        mode: input.mode,
        ...(hasProfile ? { needProfile: input.needProfile } : {}),
        ...(input.personalTraits.length > 0
          ? { personalTraits: input.personalTraits }
          : {}),
        ...(input.catalog === undefined ? {} : { catalog: input.catalog }),
      },
      input.timeoutMs,
    );
    return parseQueryData(data);
  }

  private endpoint(): Endpoint {
    const baseUrl = this.config.get<string>('experience.lightragUrl');
    const secret = this.config.get<string>('experience.lightragSecret');
    if (baseUrl === undefined || secret === undefined) {
      throw new LightragError('UNAVAILABLE', 'LightRAG is not configured');
    }
    return { baseUrl: baseUrl.replace(/\/+$/, ''), secret };
  }

  private async post(
    path: string,
    body: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown> {
    const { baseUrl, secret } = this.endpoint();
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          [SECRET_HEADER]: secret,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new LightragError('TIMEOUT', `${path} timed out`);
      }
      throw new LightragError('UNAVAILABLE', `${path} is unreachable`);
    }

    if (!response.ok) {
      // 504 (ANALYZE_TIMEOUT / QUERY_TIMEOUT) is a timeout; 502/503/other are unavailable.
      throw new LightragError(
        response.status === 504 ? 'TIMEOUT' : 'UNAVAILABLE',
        `${path} answered ${response.status}`,
      );
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error: unknown) {
      const name = error instanceof Error ? error.name : '';
      throw new LightragError(
        name === 'TimeoutError' || name === 'AbortError'
          ? 'TIMEOUT'
          : 'UNAVAILABLE',
        `${path} returned an unreadable body`,
      );
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('data' in payload)
    ) {
      throw new LightragError('UNAVAILABLE', `${path} returned no data`);
    }
    return payload.data;
  }
}
