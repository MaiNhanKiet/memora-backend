import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  ConsumeDeliveryQrOtpRequest,
  DeliveryQrOtpRequest,
} from '@app/contracts';
import { DeliveryQrOtpService } from '../../application/auth/delivery-qr-otp.service';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class DeliveryQrOtpGrpcController {
  constructor(private readonly service: DeliveryQrOtpService) {}

  @GrpcMethod('IamService', 'IssueDeliveryQrOtp')
  issue(request: DeliveryQrOtpRequest) {
    return this.service.issue(request);
  }

  @GrpcMethod('IamService', 'ConsumeDeliveryQrOtp')
  consume(request: ConsumeDeliveryQrOtpRequest) {
    return this.service.consume(request);
  }
}
