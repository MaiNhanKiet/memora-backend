import { BadRequestException, Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  CreateGuestSessionRequest,
  CreateGuestSessionResponse,
  RevokeGuestSessionRequest,
  RevokeGuestSessionResponse,
  ValidateGuestAccessTokenRequest,
  ValidateGuestAccessTokenResponse,
  ValidateGuestSessionRequest,
  ValidateGuestSessionResponse,
  ConfirmGuestIdentityVerificationRequest,
  ConfirmGuestIdentityVerificationResponse,
  SetGuestEmailRequest,
  SetGuestEmailResponse,
} from '@app/contracts';
import { GuestAccessService } from '../../application/users/guest-access.service';
import { GuestIdentityService } from '../../application/users/guest-identity.service';
import {
  optionalText,
  requireFirebaseIdToken,
  requireText,
  requireUserId,
} from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class GuestIdentityGrpcController {
  constructor(
    private readonly guests: GuestIdentityService,
    private readonly guestAccess: GuestAccessService,
  ) {}

  @GrpcMethod('IamService', 'ConfirmGuestIdentityVerification')
  confirmGuestIdentityVerification(
    request: ConfirmGuestIdentityVerificationRequest,
  ): Promise<ConfirmGuestIdentityVerificationResponse> {
    return this.guests.confirmVerification({
      firebaseIdToken: requireFirebaseIdToken(request.firebaseIdToken),
      fullName: optionalText(request.fullName, 'Full name', 150),
      guestSessionToken: request.guestSessionToken,
      clientIp: clientIp(request.clientIp),
    });
  }

  @GrpcMethod('IamService', 'SetGuestEmail')
  async setGuestEmail(
    request: SetGuestEmailRequest,
  ): Promise<SetGuestEmailResponse> {
    return {
      email: await this.guests.setEmail(
        requireUserId(request.guestUserId),
        requireText(request.email, 'Email', 255),
      ),
    };
  }

  @GrpcMethod('IamService', 'CreateGuestSession')
  createGuestSession(
    request: CreateGuestSessionRequest,
  ): Promise<CreateGuestSessionResponse> {
    return this.guestAccess.createSession(clientIp(request.clientIp));
  }

  @GrpcMethod('IamService', 'ValidateGuestSession')
  validateGuestSession(
    request: ValidateGuestSessionRequest,
  ): Promise<ValidateGuestSessionResponse> {
    return this.guestAccess.validateSession(request.guestSessionToken ?? '');
  }

  @GrpcMethod('IamService', 'ValidateGuestAccessToken')
  async validateGuestAccessToken(
    request: ValidateGuestAccessTokenRequest,
  ): Promise<ValidateGuestAccessTokenResponse> {
    const { guestUserId, ...access } =
      await this.guestAccess.validateAccessToken(
        request.guestAccessToken ?? '',
      );
    return { customerIdentityId: guestUserId, ...access };
  }

  @GrpcMethod('IamService', 'RevokeGuestSession')
  revokeGuestSession(
    request: RevokeGuestSessionRequest,
  ): Promise<RevokeGuestSessionResponse> {
    return this.guestAccess.revokeSession(request.guestSessionToken ?? '');
  }
}

function clientIp(value: string | undefined): string {
  if (value === undefined) {
    return '';
  }
  if (value.length > 128) {
    throw new BadRequestException('client_ip is invalid');
  }
  return value.trim();
}
