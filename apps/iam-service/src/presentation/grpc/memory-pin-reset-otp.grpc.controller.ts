import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  ConsumeMemoryInviteOtpRequest,
  ConsumeMemoryPinResetOtpRequest,
  MemoryInviteOtpRequest,
  MemoryPinResetOtpRequest,
} from '@app/contracts';
import { MemoryPinResetOtpService } from '../../application/auth/memory-pin-reset-otp.service';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class MemoryPinResetOtpGrpcController {
  constructor(private readonly service: MemoryPinResetOtpService) {}

  @GrpcMethod('IamService', 'IssueMemoryPinResetOtp')
  issue(request: MemoryPinResetOtpRequest) {
    return this.service.issue(request);
  }

  @GrpcMethod('IamService', 'ConsumeMemoryPinResetOtp')
  consume(request: ConsumeMemoryPinResetOtpRequest) {
    return this.service.consume(request);
  }

  @GrpcMethod('IamService', 'IssueMemoryInviteOtp')
  issueInvitation(request: MemoryInviteOtpRequest) {
    return this.service.issueInvitation(request);
  }

  @GrpcMethod('IamService', 'ConsumeMemoryInviteOtp')
  consumeInvitation(request: ConsumeMemoryInviteOtpRequest) {
    return this.service.consumeInvitation(request);
  }
}
