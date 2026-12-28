import type { BlankGeneration, ShapeTalk } from '@app/contracts';
import type {
  BlankGenerationDto,
  ShapeTalkDto,
} from '../dto/blanks.response.dto';

// A number that is 0 is not on the wire.

export function toShapeTalkDto(talk: ShapeTalk): ShapeTalkDto {
  return {
    status: talk.status ?? null,
    history: (talk.history ?? []).map(({ role, content }) => ({
      role,
      content,
    })),
    reply: talk.reply ?? null,
    notice: talk.notice ?? null,
    questions: (talk.questions ?? []).map(({ field, text, options = [] }) => ({
      field,
      text,
      options: options.map(({ label, value }) => ({ label, value })),
    })),
    summary: talk.summary ?? null,
    meshyPrompt: talk.meshyPrompt ?? null,
    generationsLeft: {
      design: talk.generationsLeft?.design ?? 0,
      today: talk.generationsLeft?.today ?? 0,
    },
    versions: (talk.versions ?? []).map(({ glbAssetId, url, createdAt }) => ({
      glbAssetId,
      url: url ?? null,
      createdAt,
    })),
  };
}

export function toBlankGenerationDto({
  state,
  stage,
  percent,
  error,
}: BlankGeneration): BlankGenerationDto {
  return {
    state,
    stage,
    percent: percent ?? 0,
    error: error ? { code: error.code, message: error.message } : null,
  };
}
