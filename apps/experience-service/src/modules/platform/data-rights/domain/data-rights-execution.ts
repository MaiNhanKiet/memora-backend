/**
 * DATA-01 (WP-C3, Leader decision 09/12/2026): background execution of an approved data-rights
 * request. START (from APPROVED, or again from FAILED) opens a new attempt; the job runs the
 * steps of the request type in order and the request ends COMPLETED, FAILED or (personalization
 * data of a ring that is not production-locked) REJECTED automatically. A step that finished in
 * an earlier attempt is not run again, and every step is idempotent, so a retry is safe.
 * The state lives in `privacy_requests.resolution_summary_json.execution`.
 */
export type DataRightsRequestType =
  | 'EXPORT_DATA'
  | 'DELETE_PERSONALIZATION_DATA'
  | 'DELETE_DIGITAL_MEMORY'
  | 'REVOKE_SHARED_ACCESS';

export const DATA_RIGHTS_STEP_CODES = [
  'COLLECT_ACCOUNT',
  'COLLECT_ORDERS',
  'COLLECT_OPERATIONS',
  'COLLECT_MEMORY',
  'UPLOAD_ARCHIVE',
  'SEND_LINK',
  'ERASE_PERSONALIZATION_SOURCES',
  'ERASE_MEMORY_CARDS',
  'REVOKE_MEMORY_ACCESS',
  'DELETE_MEMORY_MEDIA',
  'DELETE_MEMORY_CONTENTS',
] as const;
export type DataRightsStepCode = (typeof DATA_RIGHTS_STEP_CODES)[number];

/** Steps of an export that only gather data in memory; they run again until the upload is done. */
const EXPORT_COLLECT_STEPS: readonly DataRightsStepCode[] = [
  'COLLECT_ACCOUNT',
  'COLLECT_ORDERS',
  'COLLECT_OPERATIONS',
  'COLLECT_MEMORY',
];

const STEPS: Readonly<
  Record<DataRightsRequestType, readonly DataRightsStepCode[]>
> = {
  EXPORT_DATA: [...EXPORT_COLLECT_STEPS, 'UPLOAD_ARCHIVE', 'SEND_LINK'],
  DELETE_PERSONALIZATION_DATA: ['ERASE_PERSONALIZATION_SOURCES'],
  // The cards are frozen first (ERASED refuses new content), then shares, files and rows go.
  DELETE_DIGITAL_MEMORY: [
    'ERASE_MEMORY_CARDS',
    'REVOKE_MEMORY_ACCESS',
    'DELETE_MEMORY_MEDIA',
    'DELETE_MEMORY_CONTENTS',
  ],
  REVOKE_SHARED_ACCESS: ['REVOKE_MEMORY_ACCESS'],
};

export function isDataRightsRequestType(
  value: string,
): value is DataRightsRequestType {
  return Object.keys(STEPS).includes(value);
}

export type StepStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';
export type ExecutionState = 'RUNNING' | 'COMPLETED' | 'FAILED' | 'REJECTED';

export interface ExecutionStep {
  readonly code: DataRightsStepCode;
  readonly status: StepStatus;
  readonly startedAt?: string;
  readonly finishedAt?: string;
  readonly detail?: string;
  readonly errorCode?: string;
}

/** EXPORT_DATA: the uploaded archive. The object is deleted at `expiresAt`. */
export interface ExportArchive {
  readonly objectKey: string;
  readonly sizeBytes: number;
  readonly fileCount: number;
  readonly uploadedAt: string;
  readonly expiresAt: string;
  readonly emailedAt?: string;
  readonly deletedAt?: string;
}

export interface Execution {
  readonly attempt: number;
  /** BullMQ job id of the run that owns the execution; a stale run stops at its next check. */
  readonly runId?: string;
  readonly startedAt: string;
  readonly finishedAt?: string;
  readonly state: ExecutionState;
  readonly failureCode?: string;
  readonly steps: readonly ExecutionStep[];
  readonly archive?: ExportArchive;
}

/** Days the export archive and its link live (decision: link valid 7 days, then the file goes). */
export const EXPORT_RETENTION_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function exportExpiresAt(uploadedAt: Date): Date {
  return new Date(uploadedAt.getTime() + EXPORT_RETENTION_DAYS * DAY_MS);
}

export function isArchiveUsable(
  archive: ExportArchive | undefined,
  now: Date,
): archive is ExportArchive {
  return (
    archive !== undefined &&
    archive.deletedAt === undefined &&
    Date.parse(archive.expiresAt) > now.getTime()
  );
}

/**
 * New attempt for START. Steps done in an earlier attempt stay DONE, except an export whose
 * archive is gone or expired: then the whole export runs again.
 */
export function startExecution(
  previous: Execution | undefined,
  requestType: DataRightsRequestType,
  now: Date,
): Execution {
  const archive = isArchiveUsable(previous?.archive, now)
    ? previous?.archive
    : undefined;
  const done = new Set(
    (previous?.steps ?? [])
      .filter((step) => step.status === 'DONE')
      .map((step) => step.code),
  );
  if (requestType === 'EXPORT_DATA' && archive === undefined) done.clear();
  if (requestType === 'EXPORT_DATA' && !done.has('UPLOAD_ARCHIVE'))
    EXPORT_COLLECT_STEPS.forEach((code) => done.delete(code));
  return {
    attempt: (previous?.attempt ?? 0) + 1,
    startedAt: now.toISOString(),
    state: 'RUNNING',
    steps: STEPS[requestType].map(
      (code) =>
        previous?.steps.find(
          (step) => step.code === code && done.has(code),
        ) ?? { code, status: 'PENDING' },
    ),
    ...(archive === undefined ? {} : { archive }),
  };
}

export function withStep(
  execution: Execution,
  code: DataRightsStepCode,
  step: Omit<ExecutionStep, 'code'>,
): Execution {
  return {
    ...execution,
    steps: execution.steps.map((current) =>
      current.code === code ? { code, ...step } : current,
    ),
  };
}

/** Reads the stored execution; undefined for a request that was never started. */
export function readExecution(value: unknown): Execution | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const record = value as Record<string, unknown>;
  if (
    typeof record.attempt !== 'number' ||
    typeof record.startedAt !== 'string' ||
    typeof record.state !== 'string' ||
    !Array.isArray(record.steps)
  )
    return undefined;
  const steps = record.steps.flatMap((item: unknown): ExecutionStep[] => {
    if (item === null || typeof item !== 'object') return [];
    const step = item as Record<string, unknown>;
    if (
      typeof step.code !== 'string' ||
      !(DATA_RIGHTS_STEP_CODES as readonly string[]).includes(step.code) ||
      typeof step.status !== 'string'
    )
      return [];
    return [
      {
        code: step.code as DataRightsStepCode,
        status: step.status as StepStatus,
        ...optionalText(step, 'startedAt'),
        ...optionalText(step, 'finishedAt'),
        ...optionalText(step, 'detail'),
        ...optionalText(step, 'errorCode'),
      },
    ];
  });
  return {
    attempt: record.attempt,
    startedAt: record.startedAt,
    state: record.state as ExecutionState,
    steps,
    ...optionalText(record, 'runId'),
    ...optionalText(record, 'finishedAt'),
    ...optionalText(record, 'failureCode'),
    ...readArchive(record.archive),
  };
}

function readArchive(value: unknown): { archive?: ExportArchive } {
  if (value === null || typeof value !== 'object') return {};
  const archive = value as Record<string, unknown>;
  if (
    typeof archive.objectKey !== 'string' ||
    typeof archive.sizeBytes !== 'number' ||
    typeof archive.fileCount !== 'number' ||
    typeof archive.uploadedAt !== 'string' ||
    typeof archive.expiresAt !== 'string'
  )
    return {};
  return {
    archive: {
      objectKey: archive.objectKey,
      sizeBytes: archive.sizeBytes,
      fileCount: archive.fileCount,
      uploadedAt: archive.uploadedAt,
      expiresAt: archive.expiresAt,
      ...optionalText(archive, 'emailedAt'),
      ...optionalText(archive, 'deletedAt'),
    },
  };
}

function optionalText<K extends string>(
  record: Record<string, unknown>,
  key: K,
): Partial<Record<K, string>> {
  const value = record[key];
  return typeof value === 'string'
    ? ({ [key]: value } as Partial<Record<K, string>>)
    : {};
}

/**
 * A run takes over the execution. The export gathers its data in memory, so until the archive
 * is uploaded every collect step runs again in the new run (they only read).
 */
export function claimExecution(execution: Execution, runId: string): Execution {
  const uploaded = execution.steps.some(
    (step) => step.code === 'UPLOAD_ARCHIVE' && step.status === 'DONE',
  );
  return {
    ...execution,
    runId,
    steps: execution.steps.map((step) =>
      !uploaded && EXPORT_COLLECT_STEPS.includes(step.code)
        ? { code: step.code, status: 'PENDING' }
        : step,
    ),
  };
}
