import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  mapGrpcErrorToHttpException,
  type OutboundGrpcConnection,
} from '@app/common';
import type {
  ConsumeMemoryPinResetOtpRequest,
  ConsumeMemoryInviteOtpRequest,
  MemoryInviteOtpRequest,
  MemoryPinResetChallenge,
  MemoryPinResetOtpRequest,
  MemoryPinResetOtpResult,
} from '@app/contracts';
import type { Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';
import type { MemoryPinResetOtp } from '../application/memory-pin-reset-otp.port';

interface IamPinResetClient {
  issueMemoryPinResetOtp(
    request: MemoryPinResetOtpRequest,
    metadata: Metadata,
  ): Observable<MemoryPinResetChallenge>;
  consumeMemoryPinResetOtp(
    request: ConsumeMemoryPinResetOtpRequest,
    metadata: Metadata,
  ): Observable<MemoryPinResetOtpResult>;
  issueMemoryInviteOtp(
    request: MemoryInviteOtpRequest,
    metadata: Metadata,
  ): Observable<MemoryPinResetChallenge>;
  consumeMemoryInviteOtp(
    request: ConsumeMemoryInviteOtpRequest,
    metadata: Metadata,
  ): Observable<MemoryPinResetOtpResult>;
}

@Injectable()
export class IamMemoryPinResetOtp implements MemoryPinResetOtp {
  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  issue(request: MemoryPinResetOtpRequest) {
    return this.call((rpc, metadata) =>
      rpc.issueMemoryPinResetOtp(request, metadata),
    );
  }

  async consume(request: ConsumeMemoryPinResetOtpRequest) {
    const result = await this.call((rpc, metadata) =>
      rpc.consumeMemoryPinResetOtp(request, metadata),
    );
    if (!result.verified)
      throw new UnauthorizedException('Invalid verification code');
  }

  issueInvitation(request: MemoryInviteOtpRequest) {
    return this.call((rpc, metadata) =>
      rpc.issueMemoryInviteOtp(request, metadata),
    );
  }

  async consumeInvitation(request: ConsumeMemoryInviteOtpRequest) {
    const result = await this.call((rpc, metadata) =>
      rpc.consumeMemoryInviteOtp(request, metadata),
    );
    if (!result.verified)
      throw new UnauthorizedException('Invalid verification code');
  }

  private async call<T>(
    request: (service: IamPinResetClient, metadata: Metadata) => Observable<T>,
  ) {
    if (!this.iam.isConfigured)
      throw new ServiceUnavailableException(
        'Memory PIN verification is unavailable',
      );
    try {
      return await firstValueFrom(
        request(
          this.iam.service<IamPinResetClient>('IamService'),
          this.iam.metadata(),
        ).pipe(timeout(3500)),
      );
    } catch (cause: unknown) {
      throw mapGrpcErrorToHttpException(cause);
    }
  }
}
