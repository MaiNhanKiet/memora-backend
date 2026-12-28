import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PRINT_CAPTURE_SERVICE_NAME,
  type PrintAttemptImage,
  type PrintAttemptNextRequest,
  type PrintAttemptRequest,
  type PrintDeviceAttemptRequest,
  type PrintDeviceDone,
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
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CaptureDeviceUseCases } from '../application/capture-device.use-cases';
import { CaptureSessionUseCases } from '../application/capture-session.use-cases';
import { CompleteCaptureUseCase } from '../application/complete-capture.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class PrintCaptureGrpcController {
  constructor(
    private readonly devices: CaptureDeviceUseCases,
    private readonly sessions: CaptureSessionUseCases,
    private readonly completion: CompleteCaptureUseCase,
  ) {}

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'ListPrintDevices')
  listPrintDevices(
    request: PrintDeviceListRequest,
  ): Promise<PrintDeviceListResponse> {
    return this.devices.list(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'SendPrintDeviceHello')
  async sendPrintDeviceHello(
    request: PrintDeviceHelloRequest,
  ): Promise<PrintDeviceDone> {
    await this.devices.hello(request);
    return {};
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'SendPrintDeviceAttempt')
  async sendPrintDeviceAttempt(
    request: PrintDeviceAttemptRequest,
  ): Promise<PrintDeviceDone> {
    await this.devices.attempt(request);
    return {};
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'PullPrintDeviceMessages')
  pullPrintDeviceMessages(
    request: PrintDevicePullRequest,
  ): Promise<PrintDevicePullResponse> {
    return this.devices.pull(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'OpenPrintSession')
  openPrintSession(request: PrintSessionOpenRequest): Promise<PrintSession> {
    return this.sessions.open(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'ListPrintSessions')
  listPrintSessions(
    request: PrintSessionListRequest,
  ): Promise<PrintSessionListResponse> {
    return this.sessions.listOpen(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'GetPrintSession')
  getPrintSession(request: PrintSessionRequest): Promise<PrintSession> {
    return this.sessions.get(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'GetPrintAttemptImage')
  getPrintAttemptImage(
    request: PrintAttemptRequest,
  ): Promise<PrintAttemptImage> {
    return this.sessions.image(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'RejectPrintAttempt')
  rejectPrintAttempt(request: PrintAttemptRequest): Promise<PrintSession> {
    return this.sessions.reject(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'RequestPrintAttempt')
  requestPrintAttempt(request: PrintAttemptNextRequest): Promise<PrintSession> {
    return this.sessions.next(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'ClosePrintSession')
  closePrintSession(request: PrintSessionRequest): Promise<PrintSession> {
    return this.sessions.close(request);
  }

  @GrpcMethod(PRINT_CAPTURE_SERVICE_NAME, 'CompletePrintSession')
  completePrintSession(
    request: PrintSessionCompleteRequest,
  ): Promise<PrintSession> {
    return this.completion.run(request);
  }
}
