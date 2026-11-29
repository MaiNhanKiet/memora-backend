/** Runtime settings for the knowledge feature (from EXPERIENCE_KNOWLEDGE_*). */
export interface KnowledgeConfig {
  /** HMAC key of the upload token (D-AI-06). Undefined: initiate and create answer 503. */
  readonly uploadTokenSecret: string | undefined;
  /** Lifetime of the presigned PUT URL (KNOW-001: 300 s). */
  readonly uploadUrlTtlSeconds: number;
  /** Lifetime of the upload token: the window to PUT the file and call create. */
  readonly uploadTokenTtlSeconds: number;
  /** Lifetime of the presigned GET `sourceUrl` (KNOW-004: 300 s). */
  readonly downloadUrlTtlSeconds: number;
}

export const KNOWLEDGE_CONFIG = Symbol('KNOWLEDGE_CONFIG');

export const DEFAULT_KNOWLEDGE_CONFIG_TTLS = {
  uploadUrlTtlSeconds: 300,
  uploadTokenTtlSeconds: 900,
  downloadUrlTtlSeconds: 300,
} as const;

/** Lightrag workspace of every consultation document (D-AI-03 model). */
export const KNOWLEDGE_DEFAULT_WORKSPACE = 'memora_consultation';

/** Used when the document row has no type (Python expects one). */
export const KNOWLEDGE_FALLBACK_DOCUMENT_TYPE = 'general';
