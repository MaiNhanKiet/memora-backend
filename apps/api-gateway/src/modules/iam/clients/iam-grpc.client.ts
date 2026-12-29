import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ERROR_CODES,
  INTERNAL_GRPC_AUTH_METADATA_KEY,
  isRecord,
  mapGrpcErrorToHttpException,
} from '@app/common';
import { IAM_ERROR } from '@app/contracts';
import type {
  AccessPrincipalResponse,
  AuthenticateGoogleRequest,
  AuthorizationDecisionResponse,
  AuthSessionResponse,
  ChangePasswordRequest,
  CheckPermissionsRequest,
  CompleteGoogleLinkRequest,
  CompleteGoogleLinkResponse,
  CheckGoogleMobileAttemptRequest,
  CheckGoogleMobileAttemptResponse,
  CompleteGoogleMobileLoginRequest,
  CompleteGoogleMobileLoginResponse,
  ExchangeGoogleMobileLoginRequest,
  StartGoogleMobileLoginRequest,
  StartGoogleMobileLoginResponse,
  ConfirmGoogleLinkRequest,
  ConsumeGoogleLinkOAuthStateRequest,
  ConsumeGoogleLinkOAuthStateResponse,
  SaveGoogleLinkOAuthStateRequest,
  SaveGoogleLinkOAuthStateResponse,
  StartGoogleLinkRequest,
  StartGoogleLinkResponse,
  UnlinkGoogleAccountRequest,
  CheckRolesRequest,
  ConfirmRegistrationRequest,
  ForgotPasswordResponse,
  GetCurrentUserRequest,
  UpdateMyProfileRequest,
  GetMyAuthorizationRequest,
  GetUserAuthorizationResponse,
  ConfirmGuestIdentityVerificationRequest,
  ConfirmGuestIdentityVerificationResponse,
  EmailCodeChallenge,
  SendRequesterCodeRequest,
  SetGuestEmailRequest,
  SetGuestEmailResponse,
  CreateGuestSessionRequest,
  CreateGuestSessionResponse,
  ValidateGuestSessionRequest,
  ValidateGuestSessionResponse,
  ValidateGuestAccessTokenRequest,
  ValidateGuestAccessTokenResponse,
  RevokeGuestSessionRequest,
  RevokeGuestSessionResponse,
  AssignUserRoleRequest,
  AssignUserRoleResponse,
  GetUserAuthorizationRequest,
  GrantRolePermissionRequest,
  RevokeRolePermissionRequest,
  RolePermissionGrantResponse,
  GetUserByIdRequest,
  ListPermissionsResponse,
  ListRolePermissionsRequest,
  ListRolePermissionsResponse,
  ListRolesResponse,
  ListUsersRequest,
  ListUsersResponse,
  LoginRequest,
  ProvisionUserRequest,
  ProvisionUserResponse,
  ResetUserPasswordRequest,
  ResetUserPasswordResponse,
  RevokeUserRoleRequest,
  RevokeUserRoleResponse,
  UpdateUserRequest,
  UpdateUserStatusRequest,
  UpdateUserStatusResponse,
  LogoutAllRequest,
  LogoutRequest,
  RefreshTokenRequest,
  RegisterChallengeResponse,
  RegisterRequest,
  ResendVerificationEmailRequest,
  ResendVerificationEmailResponse,
  ResetPasswordRequest,
  UserResponse,
  VerifyGuestEmailRequest,
  VerifyGuestEmailResponse,
  VerifyMyPhoneRequest,
  VerifyMyPhoneResponse,
} from '@app/contracts';
import { createOutgoingGrpcMetadata } from '@app/logger';
import type { Metadata } from '@grpc/grpc-js';
import { Observable, firstValueFrom, timeout } from 'rxjs';

export const IAM_GRPC_CLIENT = 'IAM_GRPC_CLIENT';
const IAM_RPC_TIMEOUT_MS = 5000;

interface IamServiceClient {
  register(
    request: RegisterRequest,
    metadata?: Metadata,
  ): Observable<RegisterChallengeResponse>;
  confirmRegistration(
    request: ConfirmRegistrationRequest,
    metadata?: Metadata,
  ): Observable<AuthSessionResponse>;
  login(
    request: LoginRequest,
    metadata?: Metadata,
  ): Observable<AuthSessionResponse>;
  authenticateGoogle(
    request: AuthenticateGoogleRequest,
    metadata?: Metadata,
  ): Observable<AuthSessionResponse>;
  refreshToken(
    request: RefreshTokenRequest,
    metadata?: Metadata,
  ): Observable<AuthSessionResponse>;
  logout(request: LogoutRequest, metadata?: Metadata): Observable<object>;
  logoutAll(request: LogoutAllRequest, metadata?: Metadata): Observable<object>;
  resendVerificationEmail(
    request: ResendVerificationEmailRequest,
    metadata?: Metadata,
  ): Observable<ResendVerificationEmailResponse>;
  forgotPassword(
    request: { email: string },
    metadata?: Metadata,
  ): Observable<ForgotPasswordResponse>;
  resetPassword(
    request: ResetPasswordRequest,
    metadata?: Metadata,
  ): Observable<object>;
  changePassword(
    request: ChangePasswordRequest,
    metadata?: Metadata,
  ): Observable<object>;
  startGoogleLink(
    request: StartGoogleLinkRequest,
    metadata?: Metadata,
  ): Observable<StartGoogleLinkResponse>;
  completeGoogleLink(
    request: CompleteGoogleLinkRequest,
    metadata?: Metadata,
  ): Observable<CompleteGoogleLinkResponse>;
  confirmGoogleLink(
    request: ConfirmGoogleLinkRequest,
    metadata?: Metadata,
  ): Observable<UserResponse>;
  saveGoogleLinkOAuthState(
    request: SaveGoogleLinkOAuthStateRequest,
    metadata?: Metadata,
  ): Observable<SaveGoogleLinkOAuthStateResponse>;
  consumeGoogleLinkOAuthState(
    request: ConsumeGoogleLinkOAuthStateRequest,
    metadata?: Metadata,
  ): Observable<ConsumeGoogleLinkOAuthStateResponse>;
  startGoogleMobileLogin(
    request: StartGoogleMobileLoginRequest,
    metadata?: Metadata,
  ): Observable<StartGoogleMobileLoginResponse>;
  checkGoogleMobileAttempt(
    request: CheckGoogleMobileAttemptRequest,
    metadata?: Metadata,
  ): Observable<CheckGoogleMobileAttemptResponse>;
  completeGoogleMobileLogin(
    request: CompleteGoogleMobileLoginRequest,
    metadata?: Metadata,
  ): Observable<CompleteGoogleMobileLoginResponse>;
  exchangeGoogleMobileLogin(
    request: ExchangeGoogleMobileLoginRequest,
    metadata?: Metadata,
  ): Observable<AuthSessionResponse>;
  unlinkGoogleAccount(
    request: UnlinkGoogleAccountRequest,
    metadata?: Metadata,
  ): Observable<UserResponse>;
  getCurrentUser(
    request: GetCurrentUserRequest,
    metadata?: Metadata,
  ): Observable<UserResponse>;
  updateMyProfile(
    request: UpdateMyProfileRequest,
    metadata?: Metadata,
  ): Observable<UserResponse>;
  getMyAuthorization(
    request: GetMyAuthorizationRequest,
    metadata?: Metadata,
  ): Observable<GetUserAuthorizationResponse>;
  verifyMyPhone(
    request: VerifyMyPhoneRequest,
    metadata?: Metadata,
  ): Observable<VerifyMyPhoneResponse>;
  confirmGuestIdentityVerification(
    request: ConfirmGuestIdentityVerificationRequest,
    metadata?: Metadata,
  ): Observable<ConfirmGuestIdentityVerificationResponse>;
  setGuestEmail(
    request: SetGuestEmailRequest,
    metadata?: Metadata,
  ): Observable<SetGuestEmailResponse>;
  sendGuestEmailCode(
    request: { email: string },
    metadata?: Metadata,
  ): Observable<EmailCodeChallenge>;
  verifyGuestEmail(
    request: VerifyGuestEmailRequest,
    metadata?: Metadata,
  ): Observable<VerifyGuestEmailResponse>;
  sendRequesterCode(
    request: SendRequesterCodeRequest,
    metadata?: Metadata,
  ): Observable<EmailCodeChallenge>;
  createGuestSession(
    request: CreateGuestSessionRequest,
    metadata?: Metadata,
  ): Observable<CreateGuestSessionResponse>;
  validateGuestSession(
    request: ValidateGuestSessionRequest,
    metadata?: Metadata,
  ): Observable<ValidateGuestSessionResponse>;
  validateGuestAccessToken(
    request: ValidateGuestAccessTokenRequest,
    metadata?: Metadata,
  ): Observable<ValidateGuestAccessTokenResponse>;
  revokeGuestSession(
    request: RevokeGuestSessionRequest,
    metadata?: Metadata,
  ): Observable<RevokeGuestSessionResponse>;
  getUserById(
    request: GetUserByIdRequest,
    metadata?: Metadata,
  ): Observable<UserResponse>;
  listUsers(
    request: ListUsersRequest,
    metadata?: Metadata,
  ): Observable<ListUsersResponse>;
  updateUser(
    request: UpdateUserRequest,
    metadata?: Metadata,
  ): Observable<UserResponse>;
  updateUserStatus(
    request: UpdateUserStatusRequest,
    metadata?: Metadata,
  ): Observable<UpdateUserStatusResponse>;
  provisionUser(
    request: ProvisionUserRequest,
    metadata?: Metadata,
  ): Observable<ProvisionUserResponse>;
  resetUserPassword(
    request: ResetUserPasswordRequest,
    metadata?: Metadata,
  ): Observable<ResetUserPasswordResponse>;
  listRoles(
    request: Record<string, never>,
    metadata?: Metadata,
  ): Observable<ListRolesResponse>;
  listPermissions(
    request: Record<string, never>,
    metadata?: Metadata,
  ): Observable<ListPermissionsResponse>;
  assignUserRole(
    request: AssignUserRoleRequest,
    metadata?: Metadata,
  ): Observable<AssignUserRoleResponse>;
  revokeUserRole(
    request: RevokeUserRoleRequest,
    metadata?: Metadata,
  ): Observable<RevokeUserRoleResponse>;
  getUserAuthorization(
    request: GetUserAuthorizationRequest,
    metadata?: Metadata,
  ): Observable<GetUserAuthorizationResponse>;
  listRolePermissions(
    request: ListRolePermissionsRequest,
    metadata?: Metadata,
  ): Observable<ListRolePermissionsResponse>;
  grantRolePermission(
    request: GrantRolePermissionRequest,
    metadata?: Metadata,
  ): Observable<RolePermissionGrantResponse>;
  revokeRolePermission(
    request: RevokeRolePermissionRequest,
    metadata?: Metadata,
  ): Observable<RolePermissionGrantResponse>;
  validateAccessToken(
    request: { accessCredential: string },
    metadata?: Metadata,
  ): Observable<AccessPrincipalResponse>;
  checkRoles(
    request: CheckRolesRequest,
    metadata?: Metadata,
  ): Observable<AuthorizationDecisionResponse>;
  checkPermissions(
    request: CheckPermissionsRequest,
    metadata?: Metadata,
  ): Observable<AuthorizationDecisionResponse>;
}

@Injectable()
export class IamGrpcClient implements OnModuleInit {
  private iamService!: IamServiceClient;
  private readonly internalSecret: string;

  constructor(
    @Inject(IAM_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    this.internalSecret = configService.getOrThrow<string>(
      'apiGateway.internalGrpcSecret',
    );
  }

  onModuleInit(): void {
    this.iamService =
      this.grpcClient.getService<IamServiceClient>('IamService');
  }

  register(request: RegisterRequest): Promise<RegisterChallengeResponse> {
    return this.unary((metadata) =>
      this.iamService.register(request, metadata),
    );
  }

  confirmRegistration(
    registrationId: string,
    otp: string,
  ): Promise<AuthSessionResponse> {
    return this.unary((metadata) =>
      this.iamService.confirmRegistration({ registrationId, otp }, metadata),
    );
  }

  login(request: LoginRequest): Promise<AuthSessionResponse> {
    return this.unary((metadata) => this.iamService.login(request, metadata));
  }

  authenticateGoogle(idToken: string): Promise<AuthSessionResponse> {
    return this.unary((metadata) =>
      this.iamService.authenticateGoogle({ idToken }, metadata),
    );
  }

  refreshToken(refreshCredential: string): Promise<AuthSessionResponse> {
    return this.unary((metadata) =>
      this.iamService.refreshToken({ refreshCredential }, metadata),
    );
  }

  logout(refreshCredential: string): Promise<void> {
    return this.unary((metadata) =>
      this.iamService.logout({ refreshCredential }, metadata),
    ).then(() => undefined);
  }

  logoutAll(accessCredential: string): Promise<void> {
    return this.unary((metadata) =>
      this.iamService.logoutAll({ accessCredential }, metadata),
    ).then(() => undefined);
  }

  resendVerificationEmail(
    registrationId: string,
  ): Promise<ResendVerificationEmailResponse> {
    return this.unary((metadata) =>
      this.iamService.resendVerificationEmail({ registrationId }, metadata),
    );
  }

  forgotPassword(email: string): Promise<ForgotPasswordResponse> {
    return this.unary((metadata) =>
      this.iamService.forgotPassword({ email }, metadata),
    );
  }

  resetPassword(recoveryCredential: string, password: string): Promise<void> {
    return this.unary((metadata) =>
      this.iamService.resetPassword({ recoveryCredential, password }, metadata),
    ).then(() => undefined);
  }

  startGoogleLink(
    accessCredential: string,
    password: string,
  ): Promise<StartGoogleLinkResponse> {
    return this.unary((metadata) =>
      this.iamService.startGoogleLink({ accessCredential, password }, metadata),
    );
  }

  completeGoogleLink(
    intentId: string,
    idToken: string,
  ): Promise<CompleteGoogleLinkResponse> {
    return this.unary((metadata) =>
      this.iamService.completeGoogleLink({ intentId, idToken }, metadata),
    );
  }

  saveGoogleLinkOAuthState(
    accessCredential: string,
    intentId: string,
    state: string,
    codeVerifier: string,
    ttlSeconds: number,
  ): Promise<void> {
    return this.unary((metadata) =>
      this.iamService.saveGoogleLinkOAuthState(
        { accessCredential, intentId, state, codeVerifier, ttlSeconds },
        metadata,
      ),
    ).then(() => undefined);
  }

  consumeGoogleLinkOAuthState(
    state: string,
  ): Promise<ConsumeGoogleLinkOAuthStateResponse> {
    return this.unary((metadata) =>
      this.iamService.consumeGoogleLinkOAuthState({ state }, metadata),
    );
  }

  confirmGoogleLink(
    accessCredential: string,
    confirmationId: string,
  ): Promise<UserResponse> {
    return this.unary((metadata) =>
      this.iamService.confirmGoogleLink(
        { accessCredential, confirmationId },
        metadata,
      ),
    );
  }

  startGoogleMobileLogin(
    codeChallenge: string,
    redirectUri?: string,
  ): Promise<StartGoogleMobileLoginResponse> {
    return this.unary((metadata) =>
      this.iamService.startGoogleMobileLogin(
        {
          codeChallenge,
          ...(redirectUri === undefined ? {} : { redirectUri }),
        },
        metadata,
      ),
    );
  }

  async googleMobileAttempt(
    attemptId: string,
  ): Promise<{ live: boolean; redirectUri?: string }> {
    const result = await this.unary((metadata) =>
      this.iamService.checkGoogleMobileAttempt({ attemptId }, metadata),
    );
    return {
      live: result.live === true,
      ...(result.redirectUri ? { redirectUri: result.redirectUri } : {}),
    };
  }

  async isGoogleMobileAttemptLive(attemptId: string): Promise<boolean> {
    return (await this.googleMobileAttempt(attemptId)).live;
  }

  completeGoogleMobileLogin(
    attemptId: string,
    idToken: string,
  ): Promise<CompleteGoogleMobileLoginResponse> {
    return this.unary((metadata) =>
      this.iamService.completeGoogleMobileLogin(
        { attemptId, idToken },
        metadata,
      ),
    );
  }

  exchangeGoogleMobileLogin(
    request: ExchangeGoogleMobileLoginRequest,
  ): Promise<AuthSessionResponse> {
    return this.unary((metadata) =>
      this.iamService.exchangeGoogleMobileLogin(request, metadata),
    );
  }

  unlinkGoogleAccount(
    accessCredential: string,
    password: string,
  ): Promise<UserResponse> {
    return this.unary((metadata) =>
      this.iamService.unlinkGoogleAccount(
        { accessCredential, password },
        metadata,
      ),
    );
  }

  changePassword(
    accessCredential: string,
    currentPassword: string,
    password: string,
  ): Promise<void> {
    return this.unary((metadata) =>
      this.iamService.changePassword(
        { accessCredential, currentPassword, password },
        metadata,
      ),
    ).then(() => undefined);
  }

  getCurrentUser(accessCredential: string): Promise<UserResponse> {
    return this.unary((metadata) =>
      this.iamService.getCurrentUser({ accessCredential }, metadata),
    );
  }

  updateMyProfile(
    accessCredential: string,
    fullName: string,
  ): Promise<UserResponse> {
    return this.unary((metadata) =>
      this.iamService.updateMyProfile({ accessCredential, fullName }, metadata),
    );
  }

  verifyMyPhone(request: VerifyMyPhoneRequest): Promise<VerifyMyPhoneResponse> {
    return this.unary((metadata) =>
      this.iamService.verifyMyPhone(request, metadata),
    );
  }

  getMyAuthorization(
    accessCredential: string,
  ): Promise<GetUserAuthorizationResponse> {
    return this.unary((metadata) =>
      this.iamService.getMyAuthorization({ accessCredential }, metadata),
    );
  }

  confirmGuestIdentityVerification(
    request: ConfirmGuestIdentityVerificationRequest,
  ): Promise<ConfirmGuestIdentityVerificationResponse> {
    return this.unary((metadata) =>
      this.iamService.confirmGuestIdentityVerification(request, metadata),
    );
  }

  setGuestEmail(request: SetGuestEmailRequest): Promise<SetGuestEmailResponse> {
    return this.unary((metadata) =>
      this.iamService.setGuestEmail(request, metadata),
    );
  }

  sendGuestEmailCode(email: string): Promise<EmailCodeChallenge> {
    return this.unary((metadata) =>
      this.iamService.sendGuestEmailCode({ email }, metadata),
    );
  }

  verifyGuestEmail(
    request: VerifyGuestEmailRequest,
  ): Promise<VerifyGuestEmailResponse> {
    return this.unary((metadata) =>
      this.iamService.verifyGuestEmail(request, metadata),
    );
  }

  sendRequesterCode(
    request: SendRequesterCodeRequest,
  ): Promise<EmailCodeChallenge> {
    return this.unary((metadata) =>
      this.iamService.sendRequesterCode(request, metadata),
    );
  }

  createGuestSession(clientIp: string): Promise<CreateGuestSessionResponse> {
    return this.unary((metadata) =>
      this.iamService.createGuestSession({ clientIp }, metadata),
    );
  }

  validateGuestSession(
    guestSessionToken: string,
  ): Promise<ValidateGuestSessionResponse> {
    return this.unary((metadata) =>
      this.iamService.validateGuestSession({ guestSessionToken }, metadata),
    );
  }

  validateGuestAccessToken(
    guestAccessToken: string,
  ): Promise<ValidateGuestAccessTokenResponse> {
    return this.unary((metadata) =>
      this.iamService.validateGuestAccessToken({ guestAccessToken }, metadata),
    );
  }

  revokeGuestSession(
    guestSessionToken: string,
  ): Promise<RevokeGuestSessionResponse> {
    return this.unary((metadata) =>
      this.iamService.revokeGuestSession({ guestSessionToken }, metadata),
    );
  }

  getUserById(userId: string): Promise<UserResponse> {
    return this.unary((metadata) =>
      this.iamService.getUserById({ userId }, metadata),
    );
  }

  listUsers(request: ListUsersRequest): Promise<ListUsersResponse> {
    return this.unary((metadata) =>
      this.iamService.listUsers(request, metadata),
    );
  }

  updateUser(request: UpdateUserRequest): Promise<UserResponse> {
    return this.unary((metadata) =>
      this.iamService.updateUser(request, metadata),
    );
  }

  updateUserStatus(
    request: UpdateUserStatusRequest,
  ): Promise<UpdateUserStatusResponse> {
    return this.unary((metadata) =>
      this.iamService.updateUserStatus(request, metadata),
    );
  }

  provisionUser(request: ProvisionUserRequest): Promise<ProvisionUserResponse> {
    return this.unary((metadata) =>
      this.iamService.provisionUser(request, metadata),
    );
  }

  resetUserPassword(
    request: ResetUserPasswordRequest,
  ): Promise<ResetUserPasswordResponse> {
    return this.unary((metadata) =>
      this.iamService.resetUserPassword(request, metadata),
    );
  }

  listRoles(): Promise<ListRolesResponse> {
    return this.unary((metadata) => this.iamService.listRoles({}, metadata));
  }

  listPermissions(): Promise<ListPermissionsResponse> {
    return this.unary((metadata) =>
      this.iamService.listPermissions({}, metadata),
    );
  }

  assignUserRole(
    request: AssignUserRoleRequest,
  ): Promise<AssignUserRoleResponse> {
    return this.unary((metadata) =>
      this.iamService.assignUserRole(request, metadata),
    );
  }

  revokeUserRole(
    request: RevokeUserRoleRequest,
  ): Promise<RevokeUserRoleResponse> {
    return this.unary((metadata) =>
      this.iamService.revokeUserRole(request, metadata),
    );
  }

  getUserAuthorization(userId: string): Promise<GetUserAuthorizationResponse> {
    return this.unary((metadata) =>
      this.iamService.getUserAuthorization({ userId }, metadata),
    );
  }

  listRolePermissions(roleCode: string): Promise<ListRolePermissionsResponse> {
    return this.unary((metadata) =>
      this.iamService.listRolePermissions({ roleCode }, metadata),
    );
  }

  grantRolePermission(
    request: GrantRolePermissionRequest,
  ): Promise<RolePermissionGrantResponse> {
    return this.unary((metadata) =>
      this.iamService.grantRolePermission(request, metadata),
    );
  }

  revokeRolePermission(
    request: RevokeRolePermissionRequest,
  ): Promise<RolePermissionGrantResponse> {
    return this.unary((metadata) =>
      this.iamService.revokeRolePermission(request, metadata),
    );
  }

  validateAccessToken(
    accessCredential: string,
  ): Promise<AccessPrincipalResponse> {
    return this.unary((metadata) =>
      this.iamService.validateAccessToken({ accessCredential }, metadata),
    );
  }

  checkRoles(
    accessCredential: string,
    roleCodes: string[],
  ): Promise<AuthorizationDecisionResponse> {
    return this.unary((metadata) =>
      this.iamService.checkRoles({ accessCredential, roleCodes }, metadata),
    );
  }

  checkPermissions(
    accessCredential: string,
    permissionCodes: string[],
  ): Promise<AuthorizationDecisionResponse> {
    return this.unary((metadata) =>
      this.iamService.checkPermissions(
        { accessCredential, permissionCodes },
        metadata,
      ),
    );
  }

  private async unary<T>(
    call: (metadata: Metadata) => Observable<T>,
  ): Promise<T> {
    const metadata = this.createInternalMetadata();
    try {
      return await firstValueFrom(
        call(metadata).pipe(timeout(IAM_RPC_TIMEOUT_MS)),
      );
    } catch (error: unknown) {
      throw toHttpException(error);
    }
  }

  private createInternalMetadata(): Metadata {
    const metadata = createOutgoingGrpcMetadata();
    metadata.set(INTERNAL_GRPC_AUTH_METADATA_KEY, this.internalSecret);
    return metadata;
  }
}

/**
 * The shared mapper drops the message of every 5xx. This one tells the client that phone
 * verification is off or Firebase does not answer, as opposed to IAM being down.
 */
function toHttpException(error: unknown): HttpException {
  if (
    isRecord(error) &&
    error.details === IAM_ERROR.PHONE_VERIFICATION_UNAVAILABLE
  ) {
    return new HttpException(
      {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ERROR_CODES.SERVICE_UNAVAILABLE,
        message: IAM_ERROR.PHONE_VERIFICATION_UNAVAILABLE,
      },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
  return mapGrpcErrorToHttpException(error);
}
