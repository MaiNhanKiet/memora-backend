import { Body, Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common';
import type { Request } from 'express';
import { clientIpOf } from '../../../../common/http/trusted-client-ip';
import { AuthRateLimit } from '../../auth/decorators/auth-rate-limit.decorator';
import { IamGrpcClient } from '../../clients/iam-grpc.client';
import {
  ApiConfirmGuestVerificationDocs,
  ApiCreateGuestSessionDocs,
  ApiSendGuestEmailCodeDocs,
  ApiVerifyGuestEmailDocs,
} from '../docs/guest-identity.swagger';
import { ConfirmGuestVerificationRequestDto } from '../dto/request/confirm-guest-verification.request.dto';
import {
  SendGuestEmailCodeRequestDto,
  VerifyGuestEmailRequestDto,
} from '../dto/request/guest-email.request.dto';
import type {
  EmailCodeChallengeDto,
  GuestEmailResponseDto,
} from '../dto/response/guest-email.response.dto';
import type {
  GuestSessionResponseDto,
  GuestVerificationResponseDto,
} from '../dto/response/guest-verification.response.dto';
import {
  toEmailCodeChallengeDto,
  toGuestEmailResponse,
  toGuestVerificationResponse,
} from '../mappers/guest-identity-http.mapper';

@ApiTags('Guest identity')
@Controller('guest')
export class GuestIdentityController {
  constructor(private readonly iam: IamGrpcClient) {}

  @Post('sessions')
  @Public()
  @AuthRateLimit(20, 60)
  @HttpCode(201)
  @ApiCreateGuestSessionDocs()
  createSession(@Req() request: Request): Promise<GuestSessionResponseDto> {
    return this.iam.createGuestSession(clientIpOf(request) ?? '');
  }

  @Post('phone/verify')
  @Public()
  @AuthRateLimit(10, 15)
  @HttpCode(200)
  @ApiConfirmGuestVerificationDocs()
  async confirmVerification(
    @Body() body: ConfirmGuestVerificationRequestDto,
    @Req() request: Request,
    @Headers('x-guest-session') guestSessionToken?: string,
  ): Promise<GuestVerificationResponseDto> {
    return toGuestVerificationResponse(
      await this.iam.confirmGuestIdentityVerification({
        firebaseIdToken: body.firebaseIdToken,
        ...(body.fullName === undefined ? {} : { fullName: body.fullName }),
        ...(guestSessionToken === undefined ? {} : { guestSessionToken }),
        clientIp: clientIpOf(request) ?? '',
      }),
    );
  }

  @Post('email/code')
  @Public()
  @AuthRateLimit(5, 15)
  @HttpCode(200)
  @ApiSendGuestEmailCodeDocs()
  async sendEmailCode(
    @Body() { email }: SendGuestEmailCodeRequestDto,
  ): Promise<EmailCodeChallengeDto> {
    return toEmailCodeChallengeDto(await this.iam.sendGuestEmailCode(email));
  }

  @Post('email/verify')
  @Public()
  @AuthRateLimit(10, 15)
  @HttpCode(200)
  @ApiVerifyGuestEmailDocs()
  async verifyEmail(
    @Body() { challengeId, code }: VerifyGuestEmailRequestDto,
  ): Promise<GuestEmailResponseDto> {
    return toGuestEmailResponse(
      await this.iam.verifyGuestEmail({ challengeId, code }),
    );
  }
}
