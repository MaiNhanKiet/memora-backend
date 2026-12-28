import type { AiBlanksConfig } from '@app/config';
import type { BlankStage } from '@app/contracts';
import { isJsonObject } from '../../../shared/ring-configuration';
import type { BlankMaker, BlankTask } from '../application/ai-blanks.port';
import { HttpStatusError } from './http-status-error';

/** Shorter than `ORDER_LIMIT_MS` of the use case. A reference picture is sent with it. */
const ORDER_TIMEOUT_MS = 60_000;
const READ_TIMEOUT_MS = 15_000;
const TARGET_POLYCOUNT = 30_000;

const VIEWS_PROMPT = `Generate consistent separate front, side and back views of the identical ring, in that order.
Use the reference as the SAME physical ring, not a redesign. Preserve exact band silhouette, finger hole, proportions, thickness, metal and motifs.
REMOVE every gemstone, prong and stone setting, and close those spots with smooth continuous metal, so the ring is a bare metal blank.
Change only camera orientation. Show the entire ring, centered, isolated, uniform neutral lighting, no hands, no text, no props.`;

/** Meshy, https://docs.meshy.ai. Only plain answers leave this class, never its texts. */
export class MeshyBlankMaker implements BlankMaker {
  constructor(
    private readonly config: Pick<
      AiBlanksConfig,
      'meshyApiKey' | 'meshyBaseUrl' | 'imageModel' | 'model3d'
    >,
  ) {}

  async order(
    stage: BlankStage,
    prompt: string,
    images: readonly string[],
  ): Promise<string> {
    const [path, body] = this.request(stage, prompt, images);
    const answer = await this.call(path, ORDER_TIMEOUT_MS, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const taskId = answer.result ?? answer.id;
    if (typeof taskId !== 'string' || !/^[\w-]{1,100}$/.test(taskId)) {
      throw new Error('No task id');
    }
    return taskId;
  }

  async read(taskId: string): Promise<BlankTask> {
    let answer: Record<string, unknown>;
    try {
      answer = await this.call(`/tasks/${taskId}`, READ_TIMEOUT_MS);
    } catch (error: unknown) {
      if (error instanceof HttpStatusError && error.code === 404) {
        return { state: 'FAILED' };
      }
      throw error;
    }
    return toTask(answer);
  }

  private request(
    stage: BlankStage,
    prompt: string,
    images: readonly string[],
  ): [path: string, body: object] {
    const picture = {
      ai_model: this.config.imageModel,
      background: 'transparent',
    };
    switch (stage) {
      case 'IMAGE':
        return images.length === 0
          ? ['/text-to-image', { ...picture, prompt, aspect_ratio: '1:1' }]
          : [
              '/image-to-image',
              {
                ...picture,
                prompt,
                aspect_ratio: '1:1',
                reference_image_urls: images,
              },
            ];
      case 'VIEWS':
        return [
          '/image-to-image',
          {
            ...picture,
            prompt: VIEWS_PROMPT,
            reference_image_urls: images,
            generate_multi_view: true,
          },
        ];
      case 'MODEL':
        return [
          '/multi-image-to-3d',
          {
            ai_model: this.config.model3d,
            image_urls: images,
            should_texture: false,
            target_formats: ['glb'],
            should_remesh: true,
            topology: 'triangle',
            target_polycount: TARGET_POLYCOUNT,
          },
        ];
    }
  }

  private async call(
    path: string,
    timeoutMs: number,
    init?: RequestInit,
  ): Promise<Record<string, unknown>> {
    const response = await fetch(`${this.config.meshyBaseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.config.meshyApiKey}`,
        'Content-Type': 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpStatusError(response.status);
    }
    const body: unknown = await response.json();
    if (!isJsonObject(body)) throw new Error('Not an answer of Meshy');
    return body;
  }
}

function toTask(answer: Record<string, unknown>): BlankTask {
  switch (answer.status) {
    case 'FAILED':
    case 'CANCELED':
    case 'CANCELLED':
    case 'EXPIRED':
      return { state: 'FAILED' };
    case 'SUCCEEDED': {
      const output = isJsonObject(answer.output) ? answer.output : answer;
      const images: unknown[] = Array.isArray(output.image_urls)
        ? output.image_urls
        : [];
      const models = isJsonObject(output.model_urls) ? output.model_urls : {};
      return {
        state: 'SUCCEEDED',
        images: images.filter((url) => typeof url === 'string'),
        modelUrl: typeof models.glb === 'string' ? models.glb : undefined,
      };
    }
    case 'PENDING':
    case 'IN_PROGRESS':
      return { state: 'RUNNING', progress: Number(answer.progress) || 0 };
    default:
      throw new Error('Not a task of Meshy');
  }
}
