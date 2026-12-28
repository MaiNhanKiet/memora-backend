import type { BlankStage } from '@app/contracts';
import type {
  ShapeAnalysis,
  ShapeMessage,
  ShapeTalk,
} from '../domain/shape-talk';

/** `AiBlanks`, or undefined when this server has no AI. */
export const AI_BLANKS = Symbol('AI_BLANKS');

export interface AiBlanks {
  readonly analyzer: ShapeAnalyzer;
  readonly maker: BlankMaker;
  readonly files: BlankFiles;
  readonly queue: BlankQueue;
}

export interface ShapeAnalyzer {
  /**
   * REFUSED: the AI declined the description. INVALID: an answer that fits no question. Rejects when
   * there is no usable answer.
   */
  analyze(
    message: ShapeMessage,
    talk: ShapeTalk | undefined,
  ): Promise<ShapeAnalysis | 'REFUSED' | 'INVALID'>;
}

export type BlankTask =
  | { readonly state: 'RUNNING'; readonly progress: number }
  | { readonly state: 'FAILED' }
  | {
      readonly state: 'SUCCEEDED';
      readonly images: readonly string[];
      readonly modelUrl?: string;
    };

export interface BlankMaker {
  /**
   * Paid. Gives back the task id. A rejection may also mean that the task exists, so nobody may
   * call it twice for one stage. `images`: of the stage before, for IMAGE the reference if any.
   */
  order(
    stage: BlankStage,
    prompt: string,
    images: readonly string[],
  ): Promise<string>;
  /** Rejects when there is no answer now; it can be asked again. */
  read(taskId: string): Promise<BlankTask>;
}

export interface BlankUpload {
  readonly assetId: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

/** All of them reject when the storage or the other side does not answer; they can be repeated. */
export interface BlankFiles {
  /** An uploaded jpg or png of this account. */
  isReference(userId: string, assetId: string): Promise<boolean>;
  /** The picture itself as a data URI: Meshy cannot reach our storage. Undefined: not usable. */
  readReference(userId: string, assetId: string): Promise<string | undefined>;
  /** Undefined: not a file we may load, or not a GLB of at most 25 MB. */
  downloadModel(url: string): Promise<Buffer | undefined>;
  /** A private MODEL_3D of this account. */
  reserve(userId: string, file: Buffer): Promise<BlankUpload>;
  store(upload: BlankUpload, file: Buffer): Promise<void>;
}

export interface BlankJob {
  readonly designId: string;
  readonly attemptId: string;
}

export interface BlankQueue {
  /** The same attempt twice is one job. */
  add(job: BlankJob): Promise<void>;
  close(): Promise<void>;
}
