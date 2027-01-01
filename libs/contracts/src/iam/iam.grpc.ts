// Contract gRPC của IAM, khớp proto/iam/v1/iam.proto.
// RPC mới: thêm message trong proto, rồi thêm method vào IamServiceHandler.
// Phía Gateway khai báo stub Observable ngay trong grpc client, cùng chỗ gọi .pipe().

import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
  PaginationMeta,
} from '../common/pagination';

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  /** Contact data, never proven. */
  phone?: string;
  /** Raw `X-Guest-Access` value: binds the registration to that GUEST user. */
  guestAccessToken?: string;
}

export interface RegisterChallengeResponse {
  registrationId: string;
  expiresInSeconds: number;
}

export interface ConfirmRegistrationRequest {
  registrationId: string;
  otp: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthenticateGoogleRequest {
  idToken: string;
}

export interface RefreshTokenRequest {
  refreshCredential: string;
}

export interface LogoutRequest {
  refreshCredential: string;
}

export interface LogoutAllRequest {
  accessCredential: string;
}

export type LogoutResponse = Record<string, never>;

export interface ResendVerificationEmailRequest {
  registrationId: string;
}

export interface ResendVerificationEmailResponse {
  expiresInSeconds: number;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ForgotPasswordResponse {
  accepted: boolean;
}

export interface ResetPasswordRequest {
  recoveryCredential: string;
  password: string;
}

export type ResetPasswordResponse = Record<string, never>;

export interface ChangePasswordRequest {
  accessCredential: string;
  currentPassword: string;
  password: string;
}

export type ChangePasswordResponse = Record<string, never>;

export interface StartGoogleLinkRequest {
  accessCredential: string;
  password: string;
}

export interface StartGoogleLinkResponse {
  intentId: string;
}

export interface CompleteGoogleLinkRequest {
  intentId: string;
  idToken: string;
}

export interface CompleteGoogleLinkResponse {
  confirmationRequired: boolean;
  confirmationId: string;
  user?: PublicUserMessage;
}

export interface ConfirmGoogleLinkRequest {
  accessCredential: string;
  confirmationId: string;
}

export interface SaveGoogleLinkOAuthStateRequest {
  accessCredential: string;
  intentId: string;
  state: string;
  codeVerifier: string;
  ttlSeconds: number;
}

export type SaveGoogleLinkOAuthStateResponse = Record<string, never>;

export interface ConsumeGoogleLinkOAuthStateRequest {
  state: string;
}

export interface ConsumeGoogleLinkOAuthStateResponse {
  intentId: string;
  codeVerifier: string;
}

export interface StartGoogleMobileLoginRequest {
  codeChallenge: string;
  /** Allowlisted app redirect target; absent uses the App Link base. */
  redirectUri?: string;
}

export interface StartGoogleMobileLoginResponse {
  attemptId: string;
  expiresInSeconds: number;
}

export interface CheckGoogleMobileAttemptRequest {
  attemptId: string;
}

export interface CheckGoogleMobileAttemptResponse {
  live: boolean;
  redirectUri?: string;
}

export interface CompleteGoogleMobileLoginRequest {
  attemptId: string;
  idToken: string;
}

export interface CompleteGoogleMobileLoginResponse {
  code: string;
  redirectUri?: string;
}

export interface ExchangeGoogleMobileLoginRequest {
  attemptId: string;
  code: string;
  codeVerifier: string;
}

export interface UnlinkGoogleAccountRequest {
  accessCredential: string;
  password: string;
}

export interface GetCurrentUserRequest {
  accessCredential: string;
}

export interface UpdateMyProfileRequest {
  accessCredential: string;
  fullName?: string;
  /** Contact data, never proven. */
  phone?: string;
  clearPhone?: boolean;
}

export interface GetMyAuthorizationRequest {
  accessCredential: string;
}

export const GUEST_VERIFICATION_OUTCOME = {
  GUEST_VERIFIED: 'GUEST_VERIFIED',
  /** The email belongs to a REGISTERED account: the person has to sign in. */
  ACCOUNT_EXISTS: 'ACCOUNT_EXISTS',
} as const;

export type GuestVerificationOutcome =
  (typeof GUEST_VERIFICATION_OUTCOME)[keyof typeof GUEST_VERIFICATION_OUTCOME];

/** Stable `message` values of the IAM V3 contract (docs/plans/active/iam-v3-auth.md section 3). */
export const IAM_ERROR = {
  EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
  REGISTRATION_CODE_INVALID: 'REGISTRATION_CODE_INVALID',
  GUEST_ACCESS_INVALID: 'GUEST_ACCESS_INVALID',
  GUEST_PROFILE_CHANGED: 'GUEST_PROFILE_CHANGED',
  GUEST_PROFILE_LOCKED: 'GUEST_PROFILE_LOCKED',
  /** 400: wrong, used, too old, or made for something else. */
  EMAIL_CODE_INVALID: 'EMAIL_CODE_INVALID',
  GUEST_CANNOT_HAVE_ROLE: 'GUEST_CANNOT_HAVE_ROLE',
  CANNOT_MANAGE_OWN_ACCOUNT: 'CANNOT_MANAGE_OWN_ACCOUNT',
  STAFF_ACCOUNT_REQUIRED: 'STAFF_ACCOUNT_REQUIRED',
} as const;

/** Used only by the Commerce RPC `ListGuestIdentityOrders`; both go with the ordering step of V3. */
export const GUEST_ORDER_SYNC_ERROR = {
  NOT_PENDING: 'GUEST_ORDER_SYNC_NOT_PENDING',
} as const;

export interface SendGuestEmailCodeRequest {
  email: string;
}

export interface EmailCodeChallenge {
  challengeId: string;
  expiresInSeconds: number;
  retryAfterSeconds: number;
}

export interface VerifyGuestEmailRequest {
  challengeId: string;
  code: string;
  /** Used only when the guest is created. */
  fullName?: string;
  /** Raw `X-Guest-Session` value of the guest cart to bind at checkout. */
  guestSessionToken?: string;
}

export interface VerifyGuestEmailResponse {
  outcome: GuestVerificationOutcome;
  email: string;
  /** GUEST_VERIFIED only, as the two below. */
  userId?: string;
  guestAccessToken?: string;
  guestAccessExpiresInSeconds?: number;
}

export interface SendRequesterCodeRequest {
  staffUserId: string;
  email: string;
}

export interface ConfirmRequesterRequest {
  staffUserId: string;
  challengeId: string;
  code: string;
  /** Used only when the guest is created, as `phone`. */
  fullName: string;
  phone?: string;
}

export interface ConfirmRequesterResponse {
  userId: string;
}

export interface CreateGuestSessionRequest {
  clientIp: string;
}

export interface CreateGuestSessionResponse {
  guestSessionToken: string;
  expiresAt: string;
}

export interface ValidateGuestSessionRequest {
  guestSessionToken: string;
}

export interface ValidateGuestSessionResponse {
  guestSessionId: string;
  expiresAt: string;
}

export interface ValidateGuestAccessTokenRequest {
  guestAccessToken: string;
}

export interface ValidateGuestAccessTokenResponse {
  /** `users.id` of the GUEST user (name kept until every service moves to V3). */
  customerIdentityId: string;
  expiresAt: string;
  checkoutGuestSessionId?: string;
}

export interface RevokeGuestSessionRequest {
  guestSessionToken: string;
}

export interface RevokeGuestSessionResponse {
  revoked: boolean;
}

/** Internal: called by Experience for a notice to a whole role. */
export interface ListActiveUserIdsByRoleRequest {
  roleCode: string;
}

export interface ListActiveUserIdsByRoleResponse {
  /** Empty when nobody active has the role. */
  userIds: string[];
}

/** Internal: a service that decides by the state of its own data who may do a step. */
export interface CheckUserPermissionsRequest {
  userId: string;
  permissionCodes: string[];
}

export interface GetUserByIdRequest {
  userId: string;
}

export interface UserResponse {
  user: PublicUserMessage;
}

export interface ValidateAccessTokenRequest {
  accessCredential: string;
}

export interface AccessPrincipalResponse {
  userId: string;
  tokenId: string;
  emailVerified: boolean;
  /** `users.id` of a customer account until every service moves to V3; absent for staff. */
  customerIdentityId?: string;
}

export interface CheckRolesRequest {
  accessCredential: string;
  roleCodes: string[];
}

export interface CheckPermissionsRequest {
  accessCredential: string;
  permissionCodes: string[];
}

export interface AuthorizationDecisionResponse {
  allowed: boolean;
  userId: string;
}

export interface AuthSessionResponse {
  user: PublicUserMessage;
  accessCredential: string;
  refreshCredential: string;
  tokenType: string;
  expiresInSeconds: number;
  refreshExpiresInSeconds: number;
}

export const ACCOUNT_TYPES = ['GUEST', 'REGISTERED'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'LOCKED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface PublicUserMessage {
  id: string;
  /** Empty when the user has no email (guest). */
  email: string;
  fullName: string;
  accountType: AccountType;
  phone?: string;
  hasPassword: boolean;
  googleLinked: boolean;
  status: string;
  emailVerifiedAt?: string;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
  /** Admin user list only. */
  roleCodes?: string[];
}

export interface ListUsersRequest {
  pagination: GrpcPaginationRequest;
  status?: string;
  /** Partial match on email, full name or phone. */
  query?: string;
  /** GUEST or REGISTERED. */
  accountType?: string;
  /** Has a role other than CUSTOMER. */
  isStaff?: boolean;
  /** Only users holding this role. */
  roleCode?: string;
}

export interface ListUsersResponse {
  users: PublicUserMessage[];
  pagination: PaginationMeta;
}

/** Name and email of a staff account. At least one of them is set. */
export interface UpdateUserRequest {
  userId: string;
  actorUserId: string;
  fullName?: string;
  email?: string;
}

export interface UpdateUserStatusRequest {
  userId: string;
  status: string;
  actorUserId: string;
  expectedStatus?: string;
}

export interface UpdateUserStatusResponse {
  userId: string;
  status: string;
}

export interface ProvisionUserRequest {
  email: string;
  fullName: string;
  roleCode: string;
  createdByUserId: string;
  /** Absent: IAM generates one and returns it once. Never log it. */
  password?: string;
}

export interface ProvisionUserResponse {
  userId: string;
  email: string;
  status: string;
  roleCode: string;
  /** Absent or empty when the Admin chose the password. Never log it. */
  initialPassword?: string;
}

export interface ResetUserPasswordRequest {
  userId: string;
  actorUserId: string;
  /** Absent: IAM generates one and returns it once. Never log it. */
  password?: string;
}

export interface ResetUserPasswordResponse {
  userId: string;
  /** One-time; absent or empty when the Admin chose the password. Never log it. */
  temporaryPassword?: string;
}

export interface RoleCatalogItemMessage {
  code: string;
  name: string;
  description?: string;
}

export type ListRolesRequest = Record<string, never>;

export interface ListRolesResponse {
  roles: RoleCatalogItemMessage[];
}

export interface PermissionCatalogItemMessage {
  code: string;
  description?: string;
}

export type ListPermissionsRequest = Record<string, never>;

export interface ListPermissionsResponse {
  permissions: PermissionCatalogItemMessage[];
}

export interface AssignUserRoleRequest {
  userId: string;
  roleCode: string;
  assignedByUserId: string;
}

export interface AssignUserRoleResponse {
  userId: string;
  roleCode: string;
}

export interface RevokeUserRoleRequest {
  userId: string;
  roleCode: string;
  actorUserId: string;
}

export interface RevokeUserRoleResponse {
  userId: string;
  roleCode: string;
}

export interface GetUserAuthorizationRequest {
  userId: string;
}

export interface RoleSummaryMessage {
  code: string;
  name: string;
}

export interface GetUserAuthorizationResponse {
  userId: string;
  status: string;
  roleCodes: string[];
  permissionCodes: string[];
  /** GUEST or REGISTERED. */
  accountType?: AccountType;
  /** Same roles as `roleCodes`, with their display names. */
  roles?: RoleSummaryMessage[];
}

export interface ListRolePermissionsRequest {
  roleCode: string;
}

export interface ListRolePermissionsResponse {
  roleCode: string;
  permissionCodes: string[];
}

export interface GrantRolePermissionRequest {
  roleCode: string;
  permissionCode: string;
  grantedByUserId: string;
}

export interface RevokeRolePermissionRequest {
  roleCode: string;
  permissionCode: string;
  revokedByUserId: string;
}

export interface RolePermissionGrantResponse {
  roleCode: string;
  permissionCode: string;
}

export type PaginatedPublicUsers = PaginatedGrpcResult<PublicUserMessage>;

export interface IamServiceHandler {
  register(request: RegisterRequest): Promise<RegisterChallengeResponse>;
  confirmRegistration(
    request: ConfirmRegistrationRequest,
  ): Promise<AuthSessionResponse>;
  login(request: LoginRequest): Promise<AuthSessionResponse>;
  authenticateGoogle(
    request: AuthenticateGoogleRequest,
  ): Promise<AuthSessionResponse>;
  refreshToken(request: RefreshTokenRequest): Promise<AuthSessionResponse>;
  logout(request: LogoutRequest): Promise<LogoutResponse>;
  logoutAll(request: LogoutAllRequest): Promise<LogoutResponse>;
  resendVerificationEmail(
    request: ResendVerificationEmailRequest,
  ): Promise<ResendVerificationEmailResponse>;
  forgotPassword(
    request: ForgotPasswordRequest,
  ): Promise<ForgotPasswordResponse>;
  resetPassword(request: ResetPasswordRequest): Promise<ResetPasswordResponse>;
  changePassword(
    request: ChangePasswordRequest,
  ): Promise<ChangePasswordResponse>;
  startGoogleLink(
    request: StartGoogleLinkRequest,
  ): Promise<StartGoogleLinkResponse>;
  completeGoogleLink(
    request: CompleteGoogleLinkRequest,
  ): Promise<CompleteGoogleLinkResponse>;
  confirmGoogleLink(request: ConfirmGoogleLinkRequest): Promise<UserResponse>;
  saveGoogleLinkOAuthState(
    request: SaveGoogleLinkOAuthStateRequest,
  ): Promise<SaveGoogleLinkOAuthStateResponse>;
  consumeGoogleLinkOAuthState(
    request: ConsumeGoogleLinkOAuthStateRequest,
  ): Promise<ConsumeGoogleLinkOAuthStateResponse>;
  startGoogleMobileLogin(
    request: StartGoogleMobileLoginRequest,
  ): Promise<StartGoogleMobileLoginResponse>;
  checkGoogleMobileAttempt(
    request: CheckGoogleMobileAttemptRequest,
  ): Promise<CheckGoogleMobileAttemptResponse>;
  completeGoogleMobileLogin(
    request: CompleteGoogleMobileLoginRequest,
  ): Promise<CompleteGoogleMobileLoginResponse>;
  exchangeGoogleMobileLogin(
    request: ExchangeGoogleMobileLoginRequest,
  ): Promise<AuthSessionResponse>;
  unlinkGoogleAccount(
    request: UnlinkGoogleAccountRequest,
  ): Promise<UserResponse>;
  getCurrentUser(request: GetCurrentUserRequest): Promise<UserResponse>;
  updateMyProfile(request: UpdateMyProfileRequest): Promise<UserResponse>;
  getMyAuthorization(
    request: GetMyAuthorizationRequest,
  ): Promise<GetUserAuthorizationResponse>;
  getUserById(request: GetUserByIdRequest): Promise<UserResponse>;
  listUsers(request: ListUsersRequest): Promise<ListUsersResponse>;
  updateUser(request: UpdateUserRequest): Promise<UserResponse>;
  updateUserStatus(
    request: UpdateUserStatusRequest,
  ): Promise<UpdateUserStatusResponse>;
  provisionUser(request: ProvisionUserRequest): Promise<ProvisionUserResponse>;
  listRoles(request: ListRolesRequest): Promise<ListRolesResponse>;
  listPermissions(
    request: ListPermissionsRequest,
  ): Promise<ListPermissionsResponse>;
  assignUserRole(
    request: AssignUserRoleRequest,
  ): Promise<AssignUserRoleResponse>;
  revokeUserRole(
    request: RevokeUserRoleRequest,
  ): Promise<RevokeUserRoleResponse>;
  getUserAuthorization(
    request: GetUserAuthorizationRequest,
  ): Promise<GetUserAuthorizationResponse>;
  listRolePermissions(
    request: ListRolePermissionsRequest,
  ): Promise<ListRolePermissionsResponse>;
  grantRolePermission(
    request: GrantRolePermissionRequest,
  ): Promise<RolePermissionGrantResponse>;
  revokeRolePermission(
    request: RevokeRolePermissionRequest,
  ): Promise<RolePermissionGrantResponse>;
  validateAccessToken(
    request: ValidateAccessTokenRequest,
  ): Promise<AccessPrincipalResponse>;
  checkRoles(
    request: CheckRolesRequest,
  ): Promise<AuthorizationDecisionResponse>;
  checkPermissions(
    request: CheckPermissionsRequest,
  ): Promise<AuthorizationDecisionResponse>;
  sendGuestEmailCode(
    request: SendGuestEmailCodeRequest,
  ): Promise<EmailCodeChallenge>;
  verifyGuestEmail(
    request: VerifyGuestEmailRequest,
  ): Promise<VerifyGuestEmailResponse>;
  sendRequesterCode(
    request: SendRequesterCodeRequest,
  ): Promise<EmailCodeChallenge>;
  confirmRequester(
    request: ConfirmRequesterRequest,
  ): Promise<ConfirmRequesterResponse>;
  createGuestSession(
    request: CreateGuestSessionRequest,
  ): Promise<CreateGuestSessionResponse>;
  validateGuestSession(
    request: ValidateGuestSessionRequest,
  ): Promise<ValidateGuestSessionResponse>;
  validateGuestAccessToken(
    request: ValidateGuestAccessTokenRequest,
  ): Promise<ValidateGuestAccessTokenResponse>;
  revokeGuestSession(
    request: RevokeGuestSessionRequest,
  ): Promise<RevokeGuestSessionResponse>;
  listActiveUserIdsByRole(
    request: ListActiveUserIdsByRoleRequest,
  ): Promise<ListActiveUserIdsByRoleResponse>;
  checkUserPermissions(
    request: CheckUserPermissionsRequest,
  ): Promise<AuthorizationDecisionResponse>;
}
import type { VerifiedActor } from '../common/actor';

export interface MemoryPinResetOtpRequest {
  actor: VerifiedActor;
  cardId: string;
  pinBinding: string;
}

export interface ConsumeMemoryPinResetOtpRequest {
  reset: MemoryPinResetOtpRequest;
  challengeId: string;
  otp: string;
}

export interface MemoryPinResetChallenge {
  challengeId: string;
  expiresInSeconds: number;
  retryAfterSeconds: number;
  maskedEmail: string;
}

export interface MemoryPinResetOtpResult {
  verified: boolean;
}

export interface MemoryInviteOtpRequest {
  grantId: string;
  granteeEmail: string;
  invitationHash: string;
}

export interface ConsumeMemoryInviteOtpRequest {
  invitation: MemoryInviteOtpRequest;
  challengeId: string;
  otp: string;
}

export interface DeliveryQrOtpRequest {
  actor: VerifiedActor;
  orderId: string;
  sessionId: string;
  qrBinding: string;
}

export interface ConsumeDeliveryQrOtpRequest {
  scope: DeliveryQrOtpRequest;
  challengeId: string;
  otp: string;
}
