import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import type {
  AuthenticateGoogleRequest,
  AuthSessionResponse,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  LoginRequest,
  LogoutAllRequest,
  LogoutRequest,
  LogoutResponse,
  RefreshTokenRequest,
  ConfirmRegistrationRequest,
  RegisterChallengeResponse,
  RegisterRequest,
  ResendVerificationEmailRequest,
  ResendVerificationEmailResponse,
  ChangePasswordRequest,
  ChangePasswordResponse,
  CompleteGoogleLinkRequest,
  CompleteGoogleLinkResponse,
  ConfirmGoogleLinkRequest,
  CheckGoogleMobileAttemptRequest,
  CheckGoogleMobileAttemptResponse,
  CompleteGoogleMobileLoginRequest,
  CompleteGoogleMobileLoginResponse,
  ExchangeGoogleMobileLoginRequest,
  StartGoogleMobileLoginRequest,
  StartGoogleMobileLoginResponse,
  ConsumeGoogleLinkOAuthStateRequest,
  ConsumeGoogleLinkOAuthStateResponse,
  SaveGoogleLinkOAuthStateRequest,
  SaveGoogleLinkOAuthStateResponse,
  StartGoogleLinkRequest,
  StartGoogleLinkResponse,
  UnlinkGoogleAccountRequest,
  UserResponse,
  ResetPasswordRequest,
  ResetPasswordResponse,
} from '@app/contracts';
import { AuthenticationService } from '../../application/auth/authentication.service';
import { GoogleAuthService } from '../../application/auth/google-auth.service';
import { GoogleMobileLoginService } from '../../application/auth/google-mobile-login.service';
import { PasswordRecoveryService } from '../../application/auth/password-recovery.service';
import { RegistrationService } from '../../application/auth/registration.service';
import {
  requireCredential,
  requireGoogleIdToken,
  optionalText,
  requireOtp,
  requireRegistrationId,
  requireText,
} from './grpc-request';
import { InternalGrpcAuthGuard } from './internal-grpc-auth.guard';
import { toAuthSessionResponse } from './mappers/user.grpc.mapper';
import {
  toPublicUser,
  toPublicUserMessage,
} from '../../application/users/users.mapper';

@Controller()
@UseGuards(InternalGrpcAuthGuard)
export class AuthenticationGrpcController {
  constructor(
    private readonly authentication: AuthenticationService,
    private readonly googleAuth: GoogleAuthService,
    private readonly googleMobile: GoogleMobileLoginService,
    private readonly registration: RegistrationService,
    private readonly passwordRecovery: PasswordRecoveryService,
  ) {}

  @GrpcMethod('IamService', 'Register')
  async register(request: RegisterRequest): Promise<RegisterChallengeResponse> {
    return this.registration.register({
      fullName: requireText(request.fullName, 'Full name', 150),
      email: requireText(request.email, 'Email', 255),
      password: requireText(request.password, 'Password', 128),
      phone: optionalText(request.phone, 'Phone', 30),
      // An empty value is an invalid credential, never "no credential".
      guestAccessToken: request.guestAccessToken,
    });
  }

  @GrpcMethod('IamService', 'ConfirmRegistration')
  async confirmRegistration(
    request: ConfirmRegistrationRequest,
  ): Promise<AuthSessionResponse> {
    const user = await this.registration.confirm(
      requireRegistrationId(request.registrationId),
      requireOtp(request.otp),
    );
    return toAuthSessionResponse(await this.authentication.startSession(user));
  }

  @GrpcMethod('IamService', 'AuthenticateGoogle')
  async authenticateGoogle(
    request: AuthenticateGoogleRequest,
  ): Promise<AuthSessionResponse> {
    const session = await this.googleAuth.authenticate(
      requireGoogleIdToken(request.idToken),
    );
    return toAuthSessionResponse(session);
  }

  @GrpcMethod('IamService', 'Login')
  async login(request: LoginRequest): Promise<AuthSessionResponse> {
    const session = await this.authentication.login({
      email: requireText(request.email, 'Email', 255),
      password: requireText(request.password, 'Password', 128),
    });
    return toAuthSessionResponse(session);
  }

  @GrpcMethod('IamService', 'RefreshToken')
  async refreshToken(
    request: RefreshTokenRequest,
  ): Promise<AuthSessionResponse> {
    const session = await this.authentication.refresh(
      requireCredential(request.refreshCredential),
    );
    return toAuthSessionResponse(session);
  }

  @GrpcMethod('IamService', 'Logout')
  async logout(request: LogoutRequest): Promise<LogoutResponse> {
    await this.authentication.logout(
      requireCredential(request.refreshCredential),
    );
    return {};
  }

  @GrpcMethod('IamService', 'LogoutAll')
  async logoutAll(request: LogoutAllRequest): Promise<LogoutResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    await this.authentication.logoutAll(principal.user.id);
    return {};
  }

  @GrpcMethod('IamService', 'ResendVerificationEmail')
  async resendVerificationEmail(
    request: ResendVerificationEmailRequest,
  ): Promise<ResendVerificationEmailResponse> {
    return this.registration.resend(
      requireRegistrationId(request.registrationId),
    );
  }

  @GrpcMethod('IamService', 'ForgotPassword')
  async forgotPassword(
    request: ForgotPasswordRequest,
  ): Promise<ForgotPasswordResponse> {
    return this.passwordRecovery.forgotPassword(
      requireText(request.email, 'Email', 255),
    );
  }

  @GrpcMethod('IamService', 'ResetPassword')
  async resetPassword(
    request: ResetPasswordRequest,
  ): Promise<ResetPasswordResponse> {
    await this.passwordRecovery.resetPassword(
      requireCredential(request.recoveryCredential),
      requireText(request.password, 'Password', 128),
    );
    return {};
  }

  @GrpcMethod('IamService', 'ChangePassword')
  async changePassword(
    request: ChangePasswordRequest,
  ): Promise<ChangePasswordResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    await this.passwordRecovery.changePassword(
      principal.user.id,
      requireText(request.currentPassword, 'Current password', 128),
      requireText(request.password, 'Password', 128),
    );
    return {};
  }

  @GrpcMethod('IamService', 'StartGoogleLink')
  async startGoogleLink(
    request: StartGoogleLinkRequest,
  ): Promise<StartGoogleLinkResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const intentId = await this.googleAuth.startGoogleLink(
      principal.user.id,
      requireText(request.password, 'Password', 128),
    );
    return { intentId };
  }

  @GrpcMethod('IamService', 'SaveGoogleLinkOAuthState')
  async saveGoogleLinkOAuthState(
    request: SaveGoogleLinkOAuthStateRequest,
  ): Promise<SaveGoogleLinkOAuthStateResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    await this.googleAuth.saveGoogleLinkOAuthState(
      principal.user.id,
      requireText(request.intentId, 'Intent', 128),
      requireText(request.state, 'State', 256),
      requireText(request.codeVerifier, 'Verifier', 256),
      Number(request.ttlSeconds),
    );
    return {};
  }

  @GrpcMethod('IamService', 'ConsumeGoogleLinkOAuthState')
  async consumeGoogleLinkOAuthState(
    request: ConsumeGoogleLinkOAuthStateRequest,
  ): Promise<ConsumeGoogleLinkOAuthStateResponse> {
    return this.googleAuth.consumeGoogleLinkOAuthState(
      requireText(request.state, 'State', 256),
    );
  }

  @GrpcMethod('IamService', 'CompleteGoogleLink')
  async completeGoogleLink(
    request: CompleteGoogleLinkRequest,
  ): Promise<CompleteGoogleLinkResponse> {
    const result = await this.googleAuth.completeGoogleLink(
      requireText(request.intentId, 'Intent', 128),
      requireGoogleIdToken(request.idToken),
    );
    if (result.confirmationRequired) {
      return {
        confirmationRequired: true,
        confirmationId: result.confirmationId,
      };
    }
    return {
      confirmationRequired: false,
      confirmationId: '',
      user: toPublicUserMessage(toPublicUser(result.user)),
    };
  }

  @GrpcMethod('IamService', 'ConfirmGoogleLink')
  async confirmGoogleLink(
    request: ConfirmGoogleLinkRequest,
  ): Promise<UserResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const user = await this.googleAuth.confirmGoogleLink(
      principal.user.id,
      requireText(request.confirmationId, 'Confirmation', 128),
    );
    return { user: toPublicUserMessage(toPublicUser(user)) };
  }

  @GrpcMethod('IamService', 'StartGoogleMobileLogin')
  async startGoogleMobileLogin(
    request: StartGoogleMobileLoginRequest,
  ): Promise<StartGoogleMobileLoginResponse> {
    return this.googleMobile.startAttempt(
      requireText(request.codeChallenge, 'Code challenge', 128),
      optionalText(request.redirectUri, 'Redirect URI', 512),
    );
  }

  @GrpcMethod('IamService', 'CheckGoogleMobileAttempt')
  async checkGoogleMobileAttempt(
    request: CheckGoogleMobileAttemptRequest,
  ): Promise<CheckGoogleMobileAttemptResponse> {
    return this.googleMobile.inspectAttempt(
      requireText(request.attemptId, 'Attempt', 128),
    );
  }

  @GrpcMethod('IamService', 'CompleteGoogleMobileLogin')
  async completeGoogleMobileLogin(
    request: CompleteGoogleMobileLoginRequest,
  ): Promise<CompleteGoogleMobileLoginResponse> {
    return this.googleMobile.completeLogin(
      requireText(request.attemptId, 'Attempt', 128),
      requireGoogleIdToken(request.idToken),
    );
  }

  @GrpcMethod('IamService', 'ExchangeGoogleMobileLogin')
  async exchangeGoogleMobileLogin(
    request: ExchangeGoogleMobileLoginRequest,
  ): Promise<AuthSessionResponse> {
    const session = await this.googleMobile.exchange(
      requireText(request.attemptId, 'Attempt', 128),
      requireText(request.code, 'Code', 128),
      requireText(request.codeVerifier, 'Verifier', 128),
    );
    return toAuthSessionResponse(session);
  }

  @GrpcMethod('IamService', 'UnlinkGoogleAccount')
  async unlinkGoogleAccount(
    request: UnlinkGoogleAccountRequest,
  ): Promise<UserResponse> {
    const principal = await this.authentication.verifyAccessToken(
      requireCredential(request.accessCredential),
    );
    const user = await this.googleAuth.unlinkAccount(
      principal.user.id,
      requireText(request.password, 'Password', 128),
    );
    return { user: toPublicUserMessage(toPublicUser(user)) };
  }
}
