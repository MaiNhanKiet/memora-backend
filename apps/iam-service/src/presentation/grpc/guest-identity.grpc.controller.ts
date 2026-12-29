import { BadRequestException, Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  ConfirmRequesterRequest,
  ConfirmRequesterResponse,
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
  EmailCodeChallenge,
  SendGuestEmailCodeRequest,
  SendRequesterCodeRequest,
  VerifyGuestEmailRequest,
  VerifyGuestEmailResponse,
} from '@app/contracts';
import { GuestAccessService } from '../../application/users/guest-access.service';
import { GuestEmailService } from '../../application/users/guest-email.service';
import { GuestIdentityService } from '../../application/users/guest-identity.service';
import {
  optionalText,
  requireChallengeId,
  requireFirebaseIdToken,
  requireOtp,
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
    private readonly guestEmails: GuestEmailService,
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

  @GrpcMethod('IamService', 'SendGuestEmailCode')
  sendGuestEmailCode(
    request: SendGuestEmailCodeRequest,
  ): Promise<EmailCodeChallenge> {
    return this.guestEmails.sendAccessCode(
      requireText(request.email, 'Email', 255),
    );
  }

  @GrpcMethod('IamService', 'VerifyGuestEmail')
  verifyGuestEmail(
    request: VerifyGuestEmailRequest,
  ): Promise<VerifyGuestEmailResponse> {
    return this.guestEmails.verifyAccessCode(
      requireChallengeId(request.challengeId),
      requireOtp(request.code),
    );
  }

  @GrpcMethod('IamService', 'SendRequesterCode')
  sendRequesterCode(
    request: SendRequesterCodeRequest,
  ): Promise<EmailCodeChallenge> {
    return this.guestEmails.sendRequesterCode(
      requireUserId(request.staffUserId),
      requireText(request.email, 'Email', 255),
    );
  }

  @GrpcMethod('IamService', 'ConfirmRequester')
  async confirmRequester(
    request: ConfirmRequesterRequest,
  ): Promise<ConfirmRequesterResponse> {
    return {
      userId: await this.guestEmails.confirmRequester({
        staffUserId: requireUserId(request.staffUserId),
        challengeId: requireChallengeId(request.challengeId),
        code: requireOtp(request.code),
        fullName: requireText(request.fullName, 'Full name', 150),
        phone: optionalText(request.phone, 'Phone', 30),
        buyerUserId: requireUserId(request.buyerUserId),
      }),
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
