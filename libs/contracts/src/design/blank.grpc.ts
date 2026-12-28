// gRPC contracts of the V3 blanks made by AI, mirrors proto/design/v1/blank.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { Design, DesignRequest } from './design.grpc';

export const BLANK_SERVICE_NAME = 'BlankService';

export const SHAPE_STATUSES = ['NEED_INFO', 'READY', 'OUT_OF_SCOPE'] as const;
export type ShapeStatus = (typeof SHAPE_STATUSES)[number];

/** What the analyzer can ask about (docs/plans/active/ring-design-prompt-analyzer.md). */
export const SHAPE_FIELDS = [
  'subject',
  'subjectDetail',
  'placement',
  'style',
  'pose',
  'count',
  'detailLevel',
  'bandProfile',
  'openwork',
  'surface',
  'bandClosure',
  'detailAdjustments',
] as const;
export type ShapeField = (typeof SHAPE_FIELDS)[number];

/** In this order. */
export const BLANK_STAGES = ['IMAGE', 'VIEWS', 'MODEL'] as const;
export type BlankStage = (typeof BLANK_STAGES)[number];

export const BLANK_STATES = ['RUNNING', 'SUCCEEDED', 'FAILED'] as const;
export type BlankState = (typeof BLANK_STATES)[number];

export const BLANK_LIMITS = {
  MESSAGE_LENGTH: 1000,
  ANSWERS: 4,
  ANSWER_LENGTH: 120,
} as const;

export const BLANK_REASONS = {
  /** 503: the AI is not configured here. */
  UNAVAILABLE: 'AI_BLANK_UNAVAILABLE',
  /** 503: it is, but does not answer now. */
  TRY_AGAIN: 'AI_BLANK_TRY_AGAIN',
  /** 400 with details. */
  DATA_INVALID: 'BLANK_DATA_INVALID',
  /** 412 with details: a Preset, or a Custom ring that starts from a blank of the store. */
  NOT_FOR_DESIGN: 'BLANK_NOT_FOR_DESIGN',
  /** 412 with details: the AI declined the description. */
  SHAPE_REFUSED: 'BLANK_SHAPE_REFUSED',
  /** 409 with details: other messages of the same talk came first. */
  TALK_BUSY: 'BLANK_TALK_BUSY',
  /** 412 with details: the talk has no prompt yet. */
  NOT_READY: 'BLANK_NOT_READY',
  /** 412 with details: not an uploaded jpg or png of this customer. */
  REFERENCE_NOT_USABLE: 'BLANK_REFERENCE_NOT_USABLE',
  /** 409 with details: the setting `ai_generation_design_limit`. */
  DESIGN_LIMIT_REACHED: 'AI_GENERATION_DESIGN_LIMIT_REACHED',
  /** 409 with details: the setting `ai_generation_daily_limit`. */
  DAILY_LIMIT_REACHED: 'AI_GENERATION_DAILY_LIMIT_REACHED',
  /** 404: nothing was generated for this design lately. */
  GENERATION_NOT_FOUND: 'BLANK_GENERATION_NOT_FOUND',
  /** 404: not a version of this design. */
  VERSION_NOT_FOUND: 'BLANK_VERSION_NOT_FOUND',
} as const;

/** Why an attempt ended without a model: `error.code` of a FAILED generation. */
export const BLANK_FAILURES = {
  /** The AI refused the work or could not do it. */
  PROVIDER_FAILED: 'BLANK_PROVIDER_FAILED',
  FILE_INVALID: 'BLANK_FILE_INVALID',
  TIMED_OUT: 'BLANK_TIMED_OUT',
  /** The server stopped while it ordered a stage. */
  INTERRUPTED: 'BLANK_INTERRUPTED',
  /** The reference picture was deleted meanwhile. */
  REFERENCE_NOT_USABLE: BLANK_REASONS.REFERENCE_NOT_USABLE,
  /** Not given back: the customer deleted the design, ordered it or chose another blank. */
  DESIGN_DELETED: 'BLANK_DESIGN_DELETED',
  DESIGN_CHANGED: 'BLANK_DESIGN_CHANGED',
} as const;
export type BlankFailureCode =
  (typeof BLANK_FAILURES)[keyof typeof BLANK_FAILURES];

export interface ShapeLine {
  role: 'user' | 'assistant';
  content: string;
}

export interface ShapeOption {
  label: string;
  value: string;
}

export interface ShapeQuestion {
  field: ShapeField;
  text: string;
  /** Not on the wire when empty. */
  options?: ShapeOption[];
}

export interface ShapeAnswer {
  field: ShapeField;
  value: string;
  label?: string;
}

export interface BlankVersion {
  glbAssetId: string;
  url?: string;
  createdAt: string;
}

export interface GenerationsLeft {
  design: number;
  today: number;
}

export interface ShapeTalk {
  status?: ShapeStatus;
  history?: ShapeLine[];
  reply?: string;
  notice?: string;
  questions?: ShapeQuestion[];
  summary?: string;
  meshyPrompt?: string;
  generationsLeft: GenerationsLeft;
  versions?: BlankVersion[];
}

export interface ShapeMessageRequest {
  actor: VerifiedActor;
  designId: string;
  message?: string;
  answers?: ShapeAnswer[];
}

export interface BlankGenerationRequest {
  actor: VerifiedActor;
  designId: string;
  referenceAssetId?: string;
}

export interface BlankFailure {
  code: BlankFailureCode;
  message: string;
}

export interface BlankGeneration {
  state: BlankState;
  stage: BlankStage;
  percent: number;
  error?: BlankFailure;
}

export interface BlankVersionRequest {
  actor: VerifiedActor;
  designId: string;
  glbAssetId: string;
}

export interface BlankServiceClient {
  getShapeTalk(
    request: DesignRequest,
    metadata?: Metadata,
  ): Observable<ShapeTalk>;
  sendShapeMessage(
    request: ShapeMessageRequest,
    metadata?: Metadata,
  ): Observable<ShapeTalk>;
  startBlankGeneration(
    request: BlankGenerationRequest,
    metadata?: Metadata,
  ): Observable<BlankGeneration>;
  getBlankGeneration(
    request: DesignRequest,
    metadata?: Metadata,
  ): Observable<BlankGeneration>;
  selectBlankVersion(
    request: BlankVersionRequest,
    metadata?: Metadata,
  ): Observable<Design>;
}
