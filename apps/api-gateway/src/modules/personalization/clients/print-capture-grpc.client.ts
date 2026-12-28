import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  ENGRAVING_REASONS,
  PERSONALIZATION_PACKAGE,
  PRINT_CAPTURE_SERVICE_NAME,
  type PrintAttemptImage,
  type PrintAttemptNextRequest,
  type PrintAttemptRequest,
  type PrintCaptureServiceClient,
  type PrintDeviceAttemptRequest,
  type PrintDeviceHelloRequest,
  type PrintDeviceListRequest,
  type PrintDeviceListResponse,
  type PrintDevicePullRequest,
  type PrintDevicePullResponse,
  type PrintSession,
  type PrintSessionCompleteRequest,
  type PrintSessionListRequest,
  type PrintSessionListResponse,
  type PrintSessionOpenRequest,
  type PrintSessionRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const PRINT_CAPTURE_GRPC_CLIENT = 'PRINT_CAPTURE_GRPC_CLIENT';

/** Added to the time the device wants to wait. */
const PULL_GRACE_MS = 10_000;
/** Commerce stores the image first. */
const ATTEMPT_TIMEOUT_MS = 30_000;
/** Commerce has the print cleaned and drawn for each engraving, and stores all of it. */
const COMPLETE_TIMEOUT_MS = 100_000;

export function printCaptureGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: PRINT_CAPTURE_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: PERSONALIZATION_PACKAGE,
    protoFile: 'personalization/v1/print-capture.proto',
    optional: true,
  });
}

@Injectable()
export class PrintCaptureGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: PrintCaptureServiceClient;

  constructor(
    @Inject(PRINT_CAPTURE_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      ],
      unprocessableReasons: [
        ENGRAVING_REASONS.PRINT_UNREADABLE,
        ENGRAVING_REASONS.PRINT_UNUSABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.service = this.grpcClient.getService(PRINT_CAPTURE_SERVICE_NAME);
  }

  listDevices(
    request: PrintDeviceListRequest,
  ): Promise<PrintDeviceListResponse> {
    return this.unary((metadata) =>
      this.service.listPrintDevices(request, metadata),
    );
  }

  async sendHello(request: PrintDeviceHelloRequest): Promise<void> {
    await this.unary((metadata) =>
      this.service.sendPrintDeviceHello(request, metadata),
    );
  }

  async sendAttempt(request: PrintDeviceAttemptRequest): Promise<void> {
    await this.unary(
      (metadata) => this.service.sendPrintDeviceAttempt(request, metadata),
      ATTEMPT_TIMEOUT_MS,
    );
  }

  pullMessages(
    request: PrintDevicePullRequest,
  ): Promise<PrintDevicePullResponse> {
    return this.unary(
      (metadata) => this.service.pullPrintDeviceMessages(request, metadata),
      (request.waitSeconds ?? 0) * 1000 + PULL_GRACE_MS,
    );
  }

  openSession(request: PrintSessionOpenRequest): Promise<PrintSession> {
    return this.unary((metadata) =>
      this.service.openPrintSession(request, metadata),
    );
  }

  listSessions(
    request: PrintSessionListRequest,
  ): Promise<PrintSessionListResponse> {
    return this.unary((metadata) =>
      this.service.listPrintSessions(request, metadata),
    );
  }

  getSession(request: PrintSessionRequest): Promise<PrintSession> {
    return this.unary((metadata) =>
      this.service.getPrintSession(request, metadata),
    );
  }

  getAttemptImage(request: PrintAttemptRequest): Promise<PrintAttemptImage> {
    return this.unary((metadata) =>
      this.service.getPrintAttemptImage(request, metadata),
    );
  }

  rejectAttempt(request: PrintAttemptRequest): Promise<PrintSession> {
    return this.unary((metadata) =>
      this.service.rejectPrintAttempt(request, metadata),
    );
  }

  requestAttempt(request: PrintAttemptNextRequest): Promise<PrintSession> {
    return this.unary((metadata) =>
      this.service.requestPrintAttempt(request, metadata),
    );
  }

  closeSession(request: PrintSessionRequest): Promise<PrintSession> {
    return this.unary((metadata) =>
      this.service.closePrintSession(request, metadata),
    );
  }

  completeSession(request: PrintSessionCompleteRequest): Promise<PrintSession> {
    return this.unary(
      (metadata) => this.service.completePrintSession(request, metadata),
      COMPLETE_TIMEOUT_MS,
    );
  }
}
