import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import {
  mapGrpcErrorToHttpException,
  type OutboundGrpcConnection,
} from '@app/common';
import type {
  ConsumeDeliveryQrOtpRequest,
  DeliveryQrOtpRequest,
  DeliveryQrReissueChallenge,
} from '@app/contracts';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';
import type { DeliveryQrOtp } from '../application/delivery-qr-otp.port';

interface IamDeliveryQrOtp {
  issueDeliveryQrOtp(
    request: DeliveryQrOtpRequest,
    metadata: Metadata,
  ): Observable<DeliveryQrReissueChallenge>;
  consumeDeliveryQrOtp(
    request: ConsumeDeliveryQrOtpRequest,
    metadata: Metadata,
  ): Observable<{ verified: boolean }>;
}

@Injectable()
export class IamDeliveryQrOtpAdapter implements DeliveryQrOtp {
  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  issue(request: DeliveryQrOtpRequest) {
    return this.call((service, metadata) =>
      service.issueDeliveryQrOtp(request, metadata),
    );
  }

  consume(request: ConsumeDeliveryQrOtpRequest) {
    return this.call((service, metadata) =>
      service.consumeDeliveryQrOtp(request, metadata),
    );
  }

  private async call<T>(
    request: (service: IamDeliveryQrOtp, metadata: Metadata) => Observable<T>,
  ): Promise<T> {
    if (!this.iam.isConfigured)
      throw new ServiceUnavailableException(
        'Delivery QR verification is unavailable',
      );
    try {
      return await firstValueFrom(
        request(
          this.iam.service<IamDeliveryQrOtp>('IamService'),
          this.iam.metadata(),
        ).pipe(timeout(3000)),
      );
    } catch (cause: unknown) {
      throw mapGrpcErrorToHttpException(cause);
    }
  }
}
