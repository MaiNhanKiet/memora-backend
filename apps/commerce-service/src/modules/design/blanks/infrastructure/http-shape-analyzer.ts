import {
  SHAPE_FIELDS,
  SHAPE_STATUSES,
  type ShapeField,
  type ShapeQuestion,
} from '@app/contracts';
import { isJsonObject } from '../../../shared/ring-configuration';
import type { ShapeAnalyzer } from '../application/ai-blanks.port';
import type {
  ShapeAnalysis,
  ShapeMessage,
  ShapeTalk,
} from '../domain/shape-talk';
import { HttpStatusError } from './http-status-error';

/** The service itself gives up after 10 s. */
const TIMEOUT_MS = 12_000;
/** Meshy takes no longer prompt. */
const MAX_PROMPT_LENGTH = 800;

/** `POST /v1/ring-design/analyze` of memora-lightrag. It keeps nothing between two messages. */
export class HttpShapeAnalyzer implements ShapeAnalyzer {
  constructor(
    private readonly baseUrl: string,
    private readonly secret: string,
  ) {}

  async analyze(
    { message, answers }: ShapeMessage,
    talk: ShapeTalk | undefined,
  ): Promise<ShapeAnalysis | 'REFUSED' | 'INVALID'> {
    const response = await fetch(`${this.baseUrl}/v1/ring-design/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Memora-Lightrag-Secret': this.secret,
      },
      body: JSON.stringify({
        message,
        answers: answers.map(({ field, value, label }) => ({
          field,
          value,
          label,
        })),
        history: talk?.history ?? [],
        spec: talk?.analysis.spec,
        language: 'vi',
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) await response.body?.cancel();
    if (response.status === 400) return 'INVALID';
    if (response.status === 422) return 'REFUSED';
    if (!response.ok) throw new HttpStatusError(response.status);
    const body: unknown = await response.json();
    return parseAnalysis(isJsonObject(body) ? body.data : undefined);
  }
}

export function parseAnalysis(data: unknown): ShapeAnalysis {
  if (!isJsonObject(data)) throw new Error('Not an analysis');
  const status = SHAPE_STATUSES.find((item) => item === data.status);
  const reply = readText(data.reply) ?? readText(data.notice);
  const summary = readText(data.summary);
  const meshyPrompt = readText(data.meshyPrompt);
  if (
    !status ||
    !reply ||
    !isJsonObject(data.spec) ||
    (status === 'READY' &&
      (!summary || !meshyPrompt || meshyPrompt.length > MAX_PROMPT_LENGTH))
  ) {
    throw new Error('Not an analysis');
  }
  return {
    status,
    reply,
    notice: readText(data.notice),
    questions: readList(data.questions).flatMap(readQuestion),
    spec: data.spec,
    ...(status === 'READY' ? { summary, meshyPrompt } : {}),
  };
}

function readQuestion(value: Record<string, unknown>): ShapeQuestion[] {
  const field: ShapeField | undefined = SHAPE_FIELDS.find(
    (item) => item === value.field,
  );
  const text = readText(value.text);
  if (!field || !text) return [];
  const options = readList(value.options).flatMap((option) => {
    const label = readText(option.label);
    const picked = readText(option.value);
    return label && picked ? [{ label, value: picked }] : [];
  });
  return [{ field, text, options }];
}

function readList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isJsonObject) : [];
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}
