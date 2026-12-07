import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { TimeoutError } from 'rxjs';
import {
  ERROR_CODES,
  isRecord,
  isSafePublicMessage,
  mapGrpcError,
  mapGrpcErrorToHttpException,
} from '@app/common';
import {
  PERSONALIZATION_CHANGE_REQUEST_SERVICE_NAME,
  PERSONALIZATION_CONSENT_SERVICE_NAME,
  PERSONALIZATION_POLICY_SERVICE_NAME,
  type ChangeRequest,
  type CreateChangeRequestRequest,
  type DecideChangeRequestRequest,
  type ListChangeRequestsRequest,
  type ListChangeRequestsResponse,
  type PersonalizationChangeRequestServiceClient,
  PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME,
  PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME,
  type DecideDesignReviewRequest,
  type DesignReviewDetail,
  type GetDesignReviewRequest,
  type ListDesignReviewsRequest,
  type ListDesignReviewsResponse,
  type PersonalizationDesignReviewServiceClient,
  type ApproveDesignRequest,
  type DesignTransitionResponse,
  type GetPlacementRequest,
  type PersonalizationDesignPlacementServiceClient,
  type PlacementView,
  type SavePlacementRequest,
  type SubmitDesignForReviewRequest,
  type ValidatePlacementRequest,
  type ValidatePlacementResponse,
  PERSONALIZATION_FINGERPRINT_CAPTURE_SERVICE_NAME,
  PERSONALIZATION_SOUNDWAVE_UPLOAD_SERVICE_NAME,
  PERSONALIZATION_SOURCE_SERVICE_NAME,
  type AcceptConsentRequest,
  type CompleteSoundwaveUploadRequest,
  type CompleteSoundwaveUploadResponse,
  type InitiateSoundwaveUploadRequest,
  type InitiateSoundwaveUploadResponse,
  type ListSoundwaveStylesResponse,
  type SoundwaveUploadServiceClient,
  type AcceptWavecodeStyleRequest,
  type AcceptFingerprintArtworkRequest,
  type CreateFingerprintCropRequest,
  type FingerprintArtwork,
  type GetFingerprintArtworkRequest,
  type ListFingerprintFramesResponse,
  type GetSoundwaveWavecodeRequest,
  type ResegmentSoundwaveSourceRequest,
  type SelectWavecodeStyleRequest,
  type SoundwaveWavecode,
  type CaptureAttemptImage,
  type CaptureSession,
  type CloseCaptureSessionRequest,
  type CompleteCaptureSessionRequest,
  type Consent,
  type CreateCaptureSessionRequest,
  type DeviceHelloRequest,
  type PullDeviceMessagesRequest,
  type PullDeviceMessagesResponse,
  type RecordDeviceAttemptRequest,
  type GetCaptureAttemptImageRequest,
  type GetCaptureSessionRequest,
  type ListCaptureDevicesRequest,
  type ListCaptureDevicesResponse,
  type ListOrderCaptureSessionsRequest,
  type ListOrderCaptureSessionsResponse,
  type GetSourceProcessingRequest,
  type RetrySourceProcessingRequest,
  type ApproveFingerprintRecaptureRequest,
  type ListConsentsRequest,
  type ListOrderSourcesRequest,
  type ListOrderSourcesResponse,
  type ListConsentsResponse,
  type NextCaptureAttemptRequest,
  type PersonalizationConsentServiceClient,
  type CurrentPolicies,
  type PersonalizationPolicyServiceClient,
  type PersonalizationFingerprintCaptureServiceClient,
  type PersonalizationSourceServiceClient,
  type RejectCaptureAttemptRequest,
  type RevokeConsentRequest,
  type SourceProcessing,
} from '@app/contracts';
import {
  DOMAIN_RPC_TIMEOUT_MS,
  DomainGrpcClient,
} from '../../../common/grpc/domain-grpc';

/** RecordDeviceAttempt: image upload plus the result/end sends (PERSO-045). */
const DEVICE_ATTEMPT_RPC_TIMEOUT_MS = 15_000;

/**
 * SavePlacement (PERSO-016) may render a ring's own SoundWave wavecode through the worker
 * (Operations allows the worker 90 s). Stays under the 100 s Cloudflare edge limit.
 */
const SAVE_PLACEMENT_RPC_TIMEOUT_MS = 95_000;

export const OPERATIONS_PERSONALIZATION_GRPC_CLIENT =
  'OPERATIONS_PERSONALIZATION_GRPC_CLIENT';

const FAILED_PRECONDITION_MESSAGE = 'Failed precondition';
/** PERSO-010: the uploaded object failed verification. Sent as INVALID_ARGUMENT, answered 422. */
const UPLOAD_INVALID_REASON = 'UPLOAD_INVALID';
/** PERSO-038: the worker refused the crop. Sent as INVALID_ARGUMENT, answered 422. */
/** PERSO-010: the object is not in storage yet; the upload stays PENDING. INVALID_ARGUMENT, answered 422. */
const UPLOAD_FILE_MISSING_REASON = 'UPLOAD_FILE_MISSING';
const UNPROCESSABLE_REASONS: readonly string[] = [
  UPLOAD_INVALID_REASON,
  UPLOAD_FILE_MISSING_REASON,
  'ERASE_AREA_TOO_LARGE',
  'FRAME_COVERAGE_TOO_LOW',
];
/** PERSO-031: no style list from the worker and nothing cached. Answered 503 with this reason. */
const WORKER_UNAVAILABLE_REASON = 'PROCESSING_WORKER_UNAVAILABLE';
/** PERSO-016: the placement breaks the template constraints. INVALID_ARGUMENT, answered 422. */
const PLACEMENT_INVALID_REASON = 'PLACEMENT_INVALID';
/** PERSO-015..019: Commerce did not answer. UNAVAILABLE, answered 503 with this reason. */
const COMMERCE_UNAVAILABLE_REASON = 'COMMERCE_UNAVAILABLE';

/**
 * Gateway client for `memora.personalization.v1.ConsentService` and
 * `FingerprintCaptureService` (Operations).
 * The Operations target is optional: when it is not configured every call fails
 * with 503 instead of crashing Gateway startup.
 */
@Injectable()
export class PersonalizationGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private consentService!: PersonalizationConsentServiceClient;
  private policyService!: PersonalizationPolicyServiceClient;
  private captureService!: PersonalizationFingerprintCaptureServiceClient;
  private sourceService!: PersonalizationSourceServiceClient;
  private soundwaveUploadService!: SoundwaveUploadServiceClient;
  private placementService!: PersonalizationDesignPlacementServiceClient;
  private designReviewService!: PersonalizationDesignReviewServiceClient;
  private changeRequestService!: PersonalizationChangeRequestServiceClient;

  constructor(
    @Inject(OPERATIONS_PERSONALIZATION_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.consentService =
      this.grpcClient.getService<PersonalizationConsentServiceClient>(
        PERSONALIZATION_CONSENT_SERVICE_NAME,
      );
    this.policyService =
      this.grpcClient.getService<PersonalizationPolicyServiceClient>(
        PERSONALIZATION_POLICY_SERVICE_NAME,
      );
    this.captureService =
      this.grpcClient.getService<PersonalizationFingerprintCaptureServiceClient>(
        PERSONALIZATION_FINGERPRINT_CAPTURE_SERVICE_NAME,
      );
    this.sourceService =
      this.grpcClient.getService<PersonalizationSourceServiceClient>(
        PERSONALIZATION_SOURCE_SERVICE_NAME,
      );
    this.soundwaveUploadService =
      this.grpcClient.getService<SoundwaveUploadServiceClient>(
        PERSONALIZATION_SOUNDWAVE_UPLOAD_SERVICE_NAME,
      );
    this.placementService =
      this.grpcClient.getService<PersonalizationDesignPlacementServiceClient>(
        PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME,
      );
    this.designReviewService =
      this.grpcClient.getService<PersonalizationDesignReviewServiceClient>(
        PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME,
      );
    this.changeRequestService =
      this.grpcClient.getService<PersonalizationChangeRequestServiceClient>(
        PERSONALIZATION_CHANGE_REQUEST_SERVICE_NAME,
      );
  }

  acceptConsent(request: AcceptConsentRequest): Promise<Consent> {
    return this.unary((metadata) =>
      this.consentService.acceptConsent(request, metadata),
    );
  }

  listConsents(request: ListConsentsRequest): Promise<ListConsentsResponse> {
    return this.unary((metadata) =>
      this.consentService.listConsents(request, metadata),
    );
  }

  listActiveOrderConsents(
    request: ListConsentsRequest,
  ): Promise<ListConsentsResponse> {
    return this.unary((metadata) =>
      this.consentService.listActiveOrderConsents(request, metadata),
    );
  }

  revokeConsent(request: RevokeConsentRequest): Promise<Consent> {
    return this.unary((metadata) =>
      this.consentService.revokeConsent(request, metadata),
    );
  }

  createCaptureSession(
    request: CreateCaptureSessionRequest,
  ): Promise<CaptureSession> {
    return this.unary((metadata) =>
      this.captureService.createCaptureSession(request, metadata),
    );
  }

  listOrderCaptureSessions(
    request: ListOrderCaptureSessionsRequest,
  ): Promise<ListOrderCaptureSessionsResponse> {
    return this.unary((metadata) =>
      this.captureService.listOrderCaptureSessions(request, metadata),
    );
  }

  getCaptureSession(
    request: GetCaptureSessionRequest,
  ): Promise<CaptureSession> {
    return this.unary((metadata) =>
      this.captureService.getCaptureSession(request, metadata),
    );
  }

  completeCaptureSession(
    request: CompleteCaptureSessionRequest,
  ): Promise<CaptureSession> {
    return this.unary((metadata) =>
      this.captureService.completeCaptureSession(request, metadata),
    );
  }

  getCaptureAttemptImage(
    request: GetCaptureAttemptImageRequest,
  ): Promise<CaptureAttemptImage> {
    return this.unary((metadata) =>
      this.captureService.getCaptureAttemptImage(request, metadata),
    );
  }

  rejectCaptureAttempt(
    request: RejectCaptureAttemptRequest,
  ): Promise<CaptureSession> {
    return this.unary((metadata) =>
      this.captureService.rejectCaptureAttempt(request, metadata),
    );
  }

  nextCaptureAttempt(
    request: NextCaptureAttemptRequest,
  ): Promise<CaptureSession> {
    return this.unary((metadata) =>
      this.captureService.nextCaptureAttempt(request, metadata),
    );
  }

  closeCaptureSession(
    request: CloseCaptureSessionRequest,
  ): Promise<CaptureSession> {
    return this.unary((metadata) =>
      this.captureService.closeCaptureSession(request, metadata),
    );
  }

  // PERSO-044..046: USB bridge for a capture device.
  async deviceHello(request: DeviceHelloRequest): Promise<void> {
    await this.unary((metadata) =>
      this.captureService.deviceHello(request, metadata),
    );
  }

  /** Recording stores the image and then waits up to 2 s per device channel. */
  async recordDeviceAttempt(
    request: RecordDeviceAttemptRequest,
  ): Promise<void> {
    await this.unary(
      (metadata) => this.captureService.recordDeviceAttempt(request, metadata),
      DEVICE_ATTEMPT_RPC_TIMEOUT_MS,
    );
  }

  /** Long-poll: the deadline is the wait plus the normal RPC budget. */
  pullDeviceMessages(
    request: PullDeviceMessagesRequest,
  ): Promise<PullDeviceMessagesResponse> {
    return this.unary(
      (metadata) => this.captureService.pullDeviceMessages(request, metadata),
      request.waitSeconds * 1000 + DOMAIN_RPC_TIMEOUT_MS,
    );
  }

  // PERSO-047: device picker (presence + open session).
  listCaptureDevices(
    request: ListCaptureDevicesRequest,
  ): Promise<ListCaptureDevicesResponse> {
    return this.unary((metadata) =>
      this.captureService.listCaptureDevices(request, metadata),
    );
  }

  listOrderSources(
    request: ListOrderSourcesRequest,
  ): Promise<ListOrderSourcesResponse> {
    return this.unary((metadata) =>
      this.sourceService.listOrderSources(request, metadata),
    );
  }

  listOrderSourcesForReview(
    request: ListOrderSourcesRequest,
  ): Promise<ListOrderSourcesResponse> {
    return this.unary((metadata) =>
      this.sourceService.listOrderSourcesForReview(request, metadata),
    );
  }

  approveFingerprintRecapture(
    request: ApproveFingerprintRecaptureRequest,
  ): Promise<SourceProcessing> {
    return this.unary((metadata) =>
      this.sourceService.approveFingerprintRecapture(request, metadata),
    );
  }

  retrySourceProcessing(
    request: RetrySourceProcessingRequest,
  ): Promise<SourceProcessing> {
    return this.unary((metadata) =>
      this.sourceService.retrySourceProcessing(request, metadata),
    );
  }

  getSourceProcessing(
    request: GetSourceProcessingRequest,
  ): Promise<SourceProcessing> {
    return this.unary((metadata) =>
      this.sourceService.getSourceProcessing(request, metadata),
    );
  }

  getSoundwaveWavecode(
    request: GetSoundwaveWavecodeRequest,
  ): Promise<SoundwaveWavecode> {
    return this.unary((metadata) =>
      this.sourceService.getSoundwaveWavecode(request, metadata),
    );
  }

  selectWavecodeStyle(
    request: SelectWavecodeStyleRequest,
  ): Promise<SoundwaveWavecode> {
    return this.unary((metadata) =>
      this.sourceService.selectWavecodeStyle(request, metadata),
    );
  }

  acceptWavecodeStyle(
    request: AcceptWavecodeStyleRequest,
  ): Promise<SoundwaveWavecode> {
    return this.unary((metadata) =>
      this.sourceService.acceptWavecodeStyle(request, metadata),
    );
  }

  getCurrentPolicies(): Promise<CurrentPolicies> {
    return this.unary((metadata) =>
      this.policyService.getCurrentPolicies({}, metadata),
    );
  }

  listFingerprintFrames(): Promise<ListFingerprintFramesResponse> {
    return this.unary((metadata) =>
      this.sourceService.listFingerprintFrames({}, metadata),
    );
  }

  getFingerprintArtwork(
    request: GetFingerprintArtworkRequest,
  ): Promise<FingerprintArtwork> {
    return this.unary((metadata) =>
      this.sourceService.getFingerprintArtwork(request, metadata),
    );
  }

  createFingerprintCrop(
    request: CreateFingerprintCropRequest,
  ): Promise<FingerprintArtwork> {
    return this.unary((metadata) =>
      this.sourceService.createFingerprintCrop(request, metadata),
    );
  }

  acceptFingerprintArtwork(
    request: AcceptFingerprintArtworkRequest,
  ): Promise<FingerprintArtwork> {
    return this.unary((metadata) =>
      this.sourceService.acceptFingerprintArtwork(request, metadata),
    );
  }

  resegmentSoundwaveSource(
    request: ResegmentSoundwaveSourceRequest,
  ): Promise<SoundwaveWavecode> {
    return this.unary((metadata) =>
      this.sourceService.resegmentSoundwaveSource(request, metadata),
    );
  }

  initiateSoundwaveUpload(
    request: InitiateSoundwaveUploadRequest,
  ): Promise<InitiateSoundwaveUploadResponse> {
    return this.unary((metadata) =>
      this.soundwaveUploadService.initiateSoundwaveUpload(request, metadata),
    );
  }

  completeSoundwaveUpload(
    request: CompleteSoundwaveUploadRequest,
  ): Promise<CompleteSoundwaveUploadResponse> {
    return this.unary((metadata) =>
      this.soundwaveUploadService.completeSoundwaveUpload(request, metadata),
    );
  }

  listSoundwaveStyles(
    request: Record<string, never>,
  ): Promise<ListSoundwaveStylesResponse> {
    return this.unary((metadata) =>
      this.soundwaveUploadService.listSoundwaveStyles(request, metadata),
    );
  }

  getPlacement(request: GetPlacementRequest): Promise<PlacementView> {
    return this.unary((metadata) =>
      this.placementService.getPlacement(request, metadata),
    );
  }

  validatePlacement(
    request: ValidatePlacementRequest,
  ): Promise<ValidatePlacementResponse> {
    return this.unary((metadata) =>
      this.placementService.validatePlacement(request, metadata),
    );
  }

  savePlacement(request: SavePlacementRequest): Promise<PlacementView> {
    return this.unary(
      (metadata) => this.placementService.savePlacement(request, metadata),
      SAVE_PLACEMENT_RPC_TIMEOUT_MS,
    );
  }

  approveDesign(
    request: ApproveDesignRequest,
  ): Promise<DesignTransitionResponse> {
    return this.unary((metadata) =>
      this.placementService.approveDesign(request, metadata),
    );
  }

  submitDesignForReview(
    request: SubmitDesignForReviewRequest,
  ): Promise<DesignTransitionResponse> {
    return this.unary((metadata) =>
      this.placementService.submitDesignForReview(request, metadata),
    );
  }

  listDesignReviews(
    request: ListDesignReviewsRequest,
  ): Promise<ListDesignReviewsResponse> {
    return this.unary((metadata) =>
      this.designReviewService.listDesignReviews(request, metadata),
    );
  }

  getDesignReview(
    request: GetDesignReviewRequest,
  ): Promise<DesignReviewDetail> {
    return this.unary((metadata) =>
      this.designReviewService.getDesignReview(request, metadata),
    );
  }

  decideDesignReview(
    request: DecideDesignReviewRequest,
  ): Promise<DesignTransitionResponse> {
    return this.unary((metadata) =>
      this.designReviewService.decideDesignReview(request, metadata),
    );
  }

  createChangeRequest(
    request: CreateChangeRequestRequest,
  ): Promise<ChangeRequest> {
    return this.unary((metadata) =>
      this.changeRequestService.createChangeRequest(request, metadata),
    );
  }

  listChangeRequests(
    request: ListChangeRequestsRequest,
  ): Promise<ListChangeRequestsResponse> {
    return this.unary((metadata) =>
      this.changeRequestService.listChangeRequests(request, metadata),
    );
  }

  decideChangeRequest(
    request: DecideChangeRequestRequest,
  ): Promise<ChangeRequest> {
    return this.unary((metadata) =>
      this.changeRequestService.decideChangeRequest(request, metadata),
    );
  }

  /**
   * Consent and capture contract: FAILED_PRECONDITION and ALREADY_EXISTS are 409 (the shared
   * mapper turns FAILED_PRECONDITION into 412), deadline is 503. The Operations
   * reason code (for example P1_NOT_PAID) travels in the gRPC details and is
   * exposed as the error `message` only when it passes the shared safe-message
   * check; other details are never forwarded.
   */
  protected override mapError(error: unknown): HttpException {
    if (error instanceof HttpException) {
      return error;
    }
    if (error instanceof TimeoutError) {
      return unavailable();
    }
    const grpcStatus =
      isRecord(error) && typeof error.code === 'number'
        ? error.code
        : undefined;
    if (grpcStatus === GrpcStatus.DEADLINE_EXCEEDED) {
      return unavailable();
    }
    if (
      grpcStatus === GrpcStatus.INVALID_ARGUMENT &&
      UNPROCESSABLE_REASONS.includes(readReason(error))
    ) {
      return unprocessable(readReason(error));
    }
    if (grpcStatus === GrpcStatus.INVALID_ARGUMENT) {
      const violations = parsePlacementViolations(readReason(error));
      if (violations !== undefined) {
        return placementInvalid(violations);
      }
    }
    if (
      grpcStatus === GrpcStatus.UNAVAILABLE &&
      readReason(error) === WORKER_UNAVAILABLE_REASON
    ) {
      return unavailable(WORKER_UNAVAILABLE_REASON);
    }
    if (
      grpcStatus === GrpcStatus.UNAVAILABLE &&
      readReason(error) === COMMERCE_UNAVAILABLE_REASON
    ) {
      return unavailable(COMMERCE_UNAVAILABLE_REASON);
    }
    if (grpcStatus === GrpcStatus.FAILED_PRECONDITION) {
      return conflict(readReason(error));
    }
    return mapGrpcErrorToHttpException(error);
  }
}

function unavailable(message?: string): HttpException {
  const mapped = mapGrpcError({ code: GrpcStatus.UNAVAILABLE });
  return new HttpException(
    {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      code: mapped.code,
      message: message ?? mapped.message,
    },
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}

function unprocessable(message: string): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      code: ERROR_CODES.BAD_REQUEST,
      message,
    },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

/**
 * PERSO-016: Operations sends `PLACEMENT_INVALID:CODE1,CODE2` as INVALID_ARGUMENT.
 * Returns the violation codes, or undefined when the reason is not that prefix.
 */
export function parsePlacementViolations(reason: string): string[] | undefined {
  const prefix = `${PLACEMENT_INVALID_REASON}:`;
  if (!reason.startsWith(prefix)) {
    return undefined;
  }
  const codes = reason
    .slice(prefix.length)
    .split(',')
    .map((code) => code.trim())
    .filter((code) => /^[A-Z][A-Z0-9_]{0,63}$/.test(code));
  return codes;
}

/** 422 with code BAD_REQUEST, message PLACEMENT_INVALID and the violation codes in `details`. */
export function placementInvalid(violations: string[]): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      code: ERROR_CODES.BAD_REQUEST,
      message: PLACEMENT_INVALID_REASON,
      details: [{ field: 'placement', messages: violations }],
    },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

function conflict(message: string): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.CONFLICT,
      code: ERROR_CODES.CONFLICT,
      message,
    },
    HttpStatus.CONFLICT,
  );
}

function readReason(error: unknown): string {
  if (isRecord(error)) {
    const details = error.details;
    if (typeof details === 'string' && isSafePublicMessage(details)) {
      return details;
    }
  }
  return FAILED_PRECONDITION_MESSAGE;
}
