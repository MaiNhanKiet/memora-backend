/** Port to the Python processing worker (docs/api/personalization/processing-worker.md). */

export interface WorkerObject {
  readonly key: string;
  readonly sha256: string;
}

export interface WorkerOutputs {
  readonly vectorSvg: WorkerObject;
  readonly manifest: WorkerObject;
  /** Transparent PNG of the design (fingerprint v0 / crops); unset for older workers. */
  readonly alphaPng?: WorkerObject;
  /** The 3 s segment (soundwave/process only); unset for older workers and render calls. */
  readonly audioSegment?: WorkerObject;
}

export interface FingerprintArtwork {
  readonly aspectRatio: number;
  readonly hull: readonly (readonly number[])[];
}

/** One file of a style as the worker reports it. */
export interface WorkerFile {
  readonly key: string;
  readonly sha256: string;
  readonly sizeBytes: number;
}

export interface WorkerStyleFiles {
  readonly vectorSvg: WorkerFile;
  readonly alphaPng: WorkerFile;
}

export interface WavecodeResult {
  readonly scheme: string;
  /** Style the worker drew with; unset when an older worker does not report it. */
  readonly style?: string;
  /** Generated styles by code; unset when an older worker does not report them. */
  readonly styles?: Readonly<Record<string, WorkerStyleFiles>>;
  readonly levels: readonly number[];
  readonly checkBars: readonly number[];
  readonly nudgeCandidates: readonly (readonly number[])[];
}

/** High-resolution cleaned image the crops are cut from (deleted when a version is accepted). */
export interface WorkerImage extends WorkerFile {
  readonly widthPx: number;
  readonly heightPx: number;
}

/** Parameters and measurements of one fingerprint design version (PERSO-036..039). */
export interface FingerprintVersionInfo {
  readonly versionId: string;
  readonly shape: string;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly zoom: number;
  readonly erasedRatio: number;
  readonly ridgeWidthRatio: number;
  readonly minEngraveSizeMm: number;
  readonly coverage: number;
}

export interface FingerprintProcessed {
  readonly processorVersion: string;
  readonly outputs: WorkerOutputs;
  readonly artwork: FingerprintArtwork;
  /** Unset for an older worker: the artwork then cannot be edited. */
  readonly base?: WorkerImage;
  readonly version?: FingerprintVersionInfo;
}

export interface EraseStrokeInput {
  readonly radius: number;
  readonly points: readonly (readonly [number, number])[];
}

export interface FingerprintCropInput {
  readonly sourceId: string;
  readonly outputPrefix: string;
  readonly versionId: string;
  readonly shape: string;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly zoom: number;
  readonly eraseStrokes?: readonly EraseStrokeInput[];
  readonly context: WorkerContext;
}

export interface FingerprintCropRendered {
  readonly processorVersion: string | undefined;
  readonly outputs: WorkerOutputs;
  readonly artwork: FingerprintArtwork;
  readonly version: FingerprintVersionInfo;
}

export interface SelectFingerprintVersionInput {
  readonly sourceId: string;
  readonly outputPrefix: string;
  readonly versionId: string;
  readonly context: WorkerContext;
}

export interface FingerprintVersionSelected {
  readonly deleted: readonly string[];
}

export interface FingerprintFrame {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly sampleSvg: string;
}

export interface FingerprintFramesCatalog {
  readonly defaultShape: string;
  readonly shapes: readonly FingerprintFrame[];
}

export interface SoundwaveProcessed {
  readonly processorVersion: string;
  readonly measuredDurationMs: number;
  readonly outputs: WorkerOutputs;
  readonly wavecode: WavecodeResult;
}

export interface WavecodeRendered {
  /** True when the style already existed for these levels (no new files). */
  readonly reused: boolean;
  readonly processorVersion: string | undefined;
  readonly outputs: WorkerOutputs;
  readonly wavecode: WavecodeResult;
}

/** Optional traceability data the worker copies into manifest.json. */
export interface WorkerContext {
  readonly orderId: string;
  readonly sessionId?: string;
  readonly attemptNo?: number;
  readonly ringItemIds: readonly string[];
}

export interface ProcessFingerprintInput {
  readonly sourceId: string;
  readonly rawKey: string;
  readonly outputPrefix: string;
  readonly context: WorkerContext;
}

export interface ProcessSoundwaveInput {
  readonly sourceId: string;
  readonly rawKey: string;
  readonly outputPrefix: string;
  readonly contentType: string;
  readonly declaredDurationMs: number;
  readonly segmentStartMs: number;
  readonly segmentDurationMs: number;
  /** CLASSIC | HAIRLINE | OSCILLOSCOPE (PERSO-031). */
  readonly style: string;
  readonly context: WorkerContext;
}

export interface RenderWavecodeInput {
  readonly sourceId: string;
  readonly outputPrefix: string;
  readonly levels: readonly number[];
  readonly style: string;
  readonly context: WorkerContext;
}

export interface SelectWavecodeStyleInput {
  readonly sourceId: string;
  readonly outputPrefix: string;
  readonly style: string;
  readonly context: WorkerContext;
}

export interface WavecodeStyleSelected {
  /** Only the accepted style remains. */
  readonly styles: Readonly<Record<string, WorkerStyleFiles>> | undefined;
  readonly deleted: readonly string[];
}

export interface WorkerSoundwaveStyle {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly decoder: string;
  readonly sampleSvg: string;
}

export interface SoundwaveStylesCatalog {
  readonly defaultStyle: string;
  readonly styles: readonly WorkerSoundwaveStyle[];
}

export const AR_VERDICTS = ['TOT', 'DAT', 'YEU', 'KHONG_QUET_DUOC'] as const;
export type ArVerdict = (typeof AR_VERDICTS)[number];

/** POST /v1/ar/check: `artworkKey` must sit under `outputPrefix` (the report is written there). */
export interface ArCheckInput {
  readonly sourceId: string;
  readonly outputPrefix: string;
  readonly artworkKey: string;
  /** [width_mm, height_mm] of the placement. */
  readonly artworkSizeMm: readonly [number, number];
  readonly context?: WorkerContext;
}

export interface ArCheckResult {
  readonly verdict: ArVerdict;
  readonly label: string;
  readonly passed: number;
  readonly total: number;
  readonly features: number;
  readonly inkRatio: number;
  readonly checkerVersion: string;
  /** The artwork the worker measured (key and sha256 of its bytes). */
  readonly artwork: WorkerObject;
  /** True when the worker answered from a stored report of the same bytes. */
  readonly reused: boolean;
}

export type ArTargetKind = 'FINGERPRINT' | 'SOUNDWAVE';

/** POST /v1/ar/target: writes `personalization/ar/{orderId}/{ringItemId}/target.png` + `target.json`. */
export interface ArTargetInput {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly kind: ArTargetKind;
  readonly templateCode: string;
  readonly artworkKey: string;
  readonly artworkSizeMm: readonly [number, number];
  readonly sourceId?: string;
  readonly context?: WorkerContext;
}

export interface ArTargetSummary {
  readonly verdict: ArVerdict;
  readonly label: string;
  readonly passed: number;
  readonly total: number;
  readonly features: number;
}

export interface ArTargetResult {
  readonly checkerVersion: string;
  readonly targetPrefix: string;
  readonly referenceSizeMm: readonly number[];
  readonly arCheck: ArTargetSummary;
  readonly targetPng: WorkerObject;
  readonly targetJson: WorkerObject;
}

/** One reference image the frame is compared with (the worker reads it from storage). */
export interface ArScanTarget {
  readonly id: string;
  readonly key: string;
}

/** POST /v1/ar/scan: one camera frame (JPEG/PNG, base64) against up to 200 references. */
export interface ArScanInput {
  readonly frameBase64: string;
  readonly targets: readonly ArScanTarget[];
}

export interface ArScanResult {
  readonly checkerVersion: string;
  readonly matched: boolean;
  readonly targetId?: string;
  readonly confidence?: number;
  readonly inliers?: number;
  readonly correlation?: number;
  /** Four [x, y] corners of the match in the frame's own pixels. */
  readonly quad?: readonly (readonly [number, number])[];
  readonly frameWidth: number;
  readonly frameHeight: number;
  /** Targets that were missing, unreadable or without ink. */
  readonly skipped: readonly string[];
}

/**
 * DATA: the input is bad, retrying cannot help (4xx except 401/408/429).
 * UNAUTHORIZED: secret mismatch (401).
 * TRANSIENT: network, timeout, 5xx; the job retries.
 */
export type ProcessingWorkerErrorKind = 'DATA' | 'UNAUTHORIZED' | 'TRANSIENT';

export class ProcessingWorkerError extends Error {
  constructor(
    readonly kind: ProcessingWorkerErrorKind,
    message: string,
    /** Worker failure code for DATA errors; unset otherwise. */
    readonly failureCode?: string,
  ) {
    super(message);
    this.name = 'ProcessingWorkerError';
  }
}

export interface ProcessingWorkerPort {
  processFingerprint(
    input: ProcessFingerprintInput,
  ): Promise<FingerprintProcessed>;
  processSoundwave(input: ProcessSoundwaveInput): Promise<SoundwaveProcessed>;
  renderWavecode(input: RenderWavecodeInput): Promise<WavecodeRendered>;
  /** POST /v1/soundwave/select-wavecode-style (PERSO-034): keeps one style, deletes the rest. */
  selectWavecodeStyle(
    input: SelectWavecodeStyleInput,
  ): Promise<WavecodeStyleSelected>;
  /** POST /v1/fingerprint/render-crop (PERSO-038). */
  renderFingerprintCrop(
    input: FingerprintCropInput,
  ): Promise<FingerprintCropRendered>;
  /** POST /v1/fingerprint/select-version (PERSO-039): keeps one version, deletes the rest and the base. */
  selectFingerprintVersion(
    input: SelectFingerprintVersionInput,
  ): Promise<FingerprintVersionSelected>;
  /** GET /v1/fingerprint/presets (PERSO-036). */
  listFingerprintFrames(): Promise<FingerprintFramesCatalog>;
  /** GET /v1/soundwave/presets (PERSO-031). */
  listSoundwaveStyles(): Promise<SoundwaveStylesCatalog>;
  /** POST /v1/ar/check (worker 1.1.0): whether the AR scanner can read the artwork. */
  checkArScannability(input: ArCheckInput): Promise<ArCheckResult>;
  /** POST /v1/ar/target (worker 1.1.0): the scanner reference image of one ring item. */
  createArTarget(input: ArTargetInput): Promise<ArTargetResult>;
  /** POST /v1/ar/scan (worker 1.2.0): which reference one camera frame shows. */
  scanArFrame(input: ArScanInput): Promise<ArScanResult>;
}

export const PROCESSING_WORKER_PORT = Symbol('PROCESSING_WORKER_PORT');
