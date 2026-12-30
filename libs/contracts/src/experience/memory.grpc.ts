// gRPC contract of the Digital Memory of a ring, mirrors proto/experience/v1/memory.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  MemoryRing,
  RingSignatureType,
  ScannedRing,
} from '../ordering/memory-ring.grpc';

export const EXPERIENCE_PACKAGE = 'memora.experience.v1';
export const MEMORY_SERVICE_NAME = 'MemoryService';
export const SHARED_MEMORY_SERVICE_NAME = 'SharedMemoryService';
export const MEMORY_TEMPLATE_SERVICE_NAME = 'MemoryTemplateService';
export const RING_MEMORY_SERVICE_NAME = 'RingMemoryService';

export const MEMORY_STATUSES = ['DRAFT', 'ACTIVE', 'DISABLED'] as const;
export type MemoryStatus = (typeof MEMORY_STATUSES)[number];

export const MEMORY_SLOT_TYPES = ['IMAGE', 'TEXT', 'AUDIO'] as const;
export type MemorySlotType = (typeof MEMORY_SLOT_TYPES)[number];

export const MEMORY_REASONS = {
  /** 403: staff and guests never open a memory here. */
  CUSTOMER_ONLY: 'MEMORY_CUSTOMER_ONLY',
  /** 404: also for a memory of somebody else. */
  NOT_FOUND: 'MEMORY_NOT_FOUND',
  /** 400 with details. */
  CONTENT_INVALID: 'MEMORY_CONTENT_INVALID',
  /** 409: the content or the template was changed first. */
  CHANGED: 'MEMORY_CHANGED',
  /** 409: there is no content without a template. */
  TEMPLATE_REQUIRED: 'MEMORY_TEMPLATE_REQUIRED',
  /** 409: the order is not handed over yet, so it cannot be shared. */
  NOT_ACTIVE: 'MEMORY_NOT_ACTIVE',
  /** 409: it can only be read. */
  DISABLED: 'MEMORY_DISABLED',
  /** 409: the ring has no sound wave and no fingerprint, or it is not drawn yet. */
  NO_SIGNATURE: 'MEMORY_NO_SIGNATURE',
  /** 400: 4 to 6 digits. */
  PIN_INVALID: 'MEMORY_PIN_INVALID',
  /** 404 for every link that is closed, whatever the reason. */
  NOT_SHARED: 'MEMORY_NOT_SHARED',
  /** 403 with details. */
  PIN_WRONG: 'MEMORY_PIN_WRONG',
  /** 403 with details. The owner can set another PIN meanwhile. */
  PIN_LOCKED: 'MEMORY_PIN_LOCKED',
  /** 403: no view session, or the PIN was changed or removed since. */
  UNLOCK_REQUIRED: 'MEMORY_UNLOCK_REQUIRED',
  /** 503: the sessions and the tries cannot be read. The page of the owner still works. */
  SHARE_UNAVAILABLE: 'MEMORY_SHARE_UNAVAILABLE',
  /** 404. */
  SCAN_NOT_FOUND: 'AR_SCAN_SESSION_NOT_FOUND',
  /** 404. */
  TEMPLATE_NOT_FOUND: 'MEMORY_TEMPLATE_NOT_FOUND',
  /** 409: switched off, so only the memories that have it keep it. */
  TEMPLATE_NOT_ACTIVE: 'MEMORY_TEMPLATE_NOT_ACTIVE',
  /** 400 with details. */
  TEMPLATE_INVALID: 'MEMORY_TEMPLATE_INVALID',
  /** 409. */
  TEMPLATE_CODE_EXISTS: 'MEMORY_TEMPLATE_CODE_EXISTS',
  /** 409: another change was saved first. */
  TEMPLATE_STALE: 'MEMORY_TEMPLATE_STALE',
} as const;

/** 400: the camera frame. */
export const AR_FRAME_REASONS = {
  INVALID: 'AR_FRAME_INVALID',
  TOO_LARGE: 'AR_FRAME_TOO_LARGE',
  UNREADABLE: 'AR_FRAME_UNREADABLE',
} as const;

export interface MemoryListRequest {
  actor: VerifiedActor;
  page: number;
  limit: number;
}

export interface MemoryListResponse {
  items?: Memory[];
  /** 0 is not on the wire. */
  total?: number;
}

export interface MemoryRequest {
  actor: VerifiedActor;
  memoryId: string;
}

export interface MemoryTemplateLook {
  templateId: string;
  code: string;
  name: string;
  /** #RRGGBB. */
  textColor?: string;
  backgroundColor?: string;
  preview?: CatalogAssetLink;
}

export interface Memory {
  memoryId: string;
  status: MemoryStatus;
  ring: MemoryRing;
  /** Absent: none chosen yet. */
  template?: MemoryTemplateLook;
  /** It has a PIN and is ACTIVE. false is not on the wire. */
  shared?: boolean;
  canEdit?: boolean;
  canShare?: boolean;
  activatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemorySlot {
  key: string;
  type: MemorySlotType;
  /** Of a TEXT, when the template says so. */
  maxLength?: number;
}

export interface MemoryFile {
  assetId: string;
  mimeType: string;
  sizeBytes: string;
  /** Ten minutes. Absent: the file service does not answer. */
  url?: string;
  expiresAt?: string;
}

export interface MemorySlotContent {
  slot: MemorySlot;
  /** One of the two, or none when the slot is empty. */
  text?: string;
  file?: MemoryFile;
}

/** The sound wave or the fingerprint that is engraved on the ring. */
export interface MemorySignature {
  type: RingSignatureType;
  /** On the page. false is not on the wire. */
  visible?: boolean;
  /** Only while it is visible. */
  file?: MemoryFile;
}

export interface MemoryContent {
  memoryId: string;
  status: MemoryStatus;
  template?: MemoryTemplateLook;
  /** In the order of the template. */
  slots?: MemorySlotContent[];
  /** Of the template and the content together. Sent back with the next change. */
  revision: string;
  /** Absent: the ring has none. */
  signature?: MemorySignature;
  /** The Manager changed the template since. Choosing it again takes the new one. false is not on the wire. */
  newerTemplate?: boolean;
}

export interface MemorySlotInput {
  key: string;
  /** Exactly one of the two. */
  text?: string;
  assetId?: string;
}

export interface MemoryContentSaveRequest extends MemoryRequest {
  slots?: MemorySlotInput[];
  expectedRevision: string;
}

export interface MemoryTemplateChoiceRequest extends MemoryRequest {
  templateId: string;
  expectedRevision: string;
}

export interface MemorySignatureRequest extends MemoryRequest {
  /** false is not on the wire. */
  visible?: boolean;
}

export interface MemoryPinRequest extends MemoryRequest {
  pin: string;
}

export interface ActiveTemplatesRequest {
  actor: VerifiedActor;
}

export interface TemplateOption {
  look: MemoryTemplateLook;
  slots?: MemorySlot[];
}

export interface ActiveTemplatesResponse {
  items?: TemplateOption[];
}

export interface MemoryUnlockRequest {
  memoryId: string;
  pin: string;
}

export interface MemoryUnlockResponse {
  unlockToken: string;
  expiresInSeconds: number;
}

export interface SharedMemoryRequest {
  memoryId: string;
  unlockToken: string;
}

export interface SharedMemory {
  memoryId: string;
  template?: MemoryTemplateLook;
  slots?: MemorySlotContent[];
  /** Absent: the owner does not show it. */
  signature?: MemorySignature;
}

export interface RingScanRequest {
  frame: Uint8Array;
}

export interface RingScanResponse {
  /** false is not on the wire. */
  matched?: boolean;
  scanToken?: string;
  expiresAt?: string;
  confidence?: number;
  /** x0, y0, ..., x3, y3 in pixels of the frame. */
  quad?: number[];
  frameWidth?: number;
  frameHeight?: number;
  /** To draw it in 3D before the PIN. Nothing of the memory. */
  ring?: ScannedRing;
}

export interface ScannedMemoryUnlockRequest {
  scanToken: string;
  pin: string;
}

export interface ScannedMemoryRequest {
  scanToken: string;
  unlockToken: string;
}

export interface MemoryTemplate extends MemoryTemplateLook {
  slots?: MemorySlot[];
  /** 0 and false are not on the wire. */
  sortOrder?: number;
  active?: boolean;
  /** How many memories have it. */
  usageCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryTemplateListRequest {
  /** Absent: all of them. */
  active?: boolean;
}

export interface MemoryTemplateListResponse {
  items?: MemoryTemplate[];
}

export interface MemoryTemplateRequest {
  templateId: string;
}

export interface MemoryTemplateCreateRequest {
  actor: VerifiedActor;
  code: string;
  name: string;
  textColor: string;
  backgroundColor: string;
  /** A public picture. */
  previewAssetId?: string;
  slots?: MemorySlot[];
  sortOrder?: number;
}

/** Absent fields stay. The code never changes. */
export interface MemoryTemplateUpdateRequest {
  actor: VerifiedActor;
  templateId: string;
  /** `updatedAt` of the last read. */
  expectedUpdatedAt: string;
  name?: string;
  textColor?: string;
  backgroundColor?: string;
  /** '' removes it. */
  previewAssetId?: string;
  slots?: { items?: MemorySlot[] };
  sortOrder?: number;
  active?: boolean;
}

/** Of one call from commerce-service. */
export const RING_MEMORIES_MAX = 200;

export interface RingMemoriesRequest {
  ringItemIds: string[];
}

export interface RingMemoriesResponse {
  /** 0 is not on the wire. */
  changed?: number;
}

export interface RingMemoryState {
  ringItemId: string;
  status: MemoryStatus;
}

export interface RingMemoryStatesResponse {
  items?: RingMemoryState[];
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface MemoryServiceClient {
  listMemories: Call<MemoryListRequest, MemoryListResponse>;
  getMemory: Call<MemoryRequest, Memory>;
  getMemoryContent: Call<MemoryRequest, MemoryContent>;
  saveMemoryContent: Call<MemoryContentSaveRequest, MemoryContent>;
  chooseMemoryTemplate: Call<MemoryTemplateChoiceRequest, MemoryContent>;
  setMemorySignature: Call<MemorySignatureRequest, MemoryContent>;
  setMemoryPin: Call<MemoryPinRequest, Memory>;
  removeMemoryPin: Call<MemoryRequest, Memory>;
  listActiveTemplates: Call<ActiveTemplatesRequest, ActiveTemplatesResponse>;
}

export interface SharedMemoryServiceClient {
  unlockMemory: Call<MemoryUnlockRequest, MemoryUnlockResponse>;
  getSharedMemory: Call<SharedMemoryRequest, SharedMemory>;
  scanRing: Call<RingScanRequest, RingScanResponse>;
  unlockScannedMemory: Call<ScannedMemoryUnlockRequest, MemoryUnlockResponse>;
  getScannedMemory: Call<ScannedMemoryRequest, SharedMemory>;
}

export interface MemoryTemplateServiceClient {
  listTemplates: Call<MemoryTemplateListRequest, MemoryTemplateListResponse>;
  getTemplate: Call<MemoryTemplateRequest, MemoryTemplate>;
  createTemplate: Call<MemoryTemplateCreateRequest, MemoryTemplate>;
  updateTemplate: Call<MemoryTemplateUpdateRequest, MemoryTemplate>;
}

export interface RingMemoryServiceClient {
  createRingMemories: Call<RingMemoriesRequest, RingMemoriesResponse>;
  activateRingMemories: Call<RingMemoriesRequest, RingMemoriesResponse>;
  disableRingMemories: Call<RingMemoriesRequest, RingMemoriesResponse>;
  listRingMemoryStates: Call<RingMemoriesRequest, RingMemoryStatesResponse>;
}
