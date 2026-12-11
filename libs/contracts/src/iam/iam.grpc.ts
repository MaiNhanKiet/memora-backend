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
  phone?: string;
}

export interface RegisterChallengeResponse {
  expiresInSeconds: number;
}

export interface ConfirmRegistrationRequest {
  email: string;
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
  email: string;
}

export interface ResendVerificationEmailResponse {
  alreadyVerified: boolean;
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
  phone?: string;
  clearPhone: boolean;
}

export interface GetMyAuthorizationRequest {
  accessCredential: string;
}

export interface RequestGuestIdentityVerificationRequest {
  contactEmail: string;
  clientIp: string;
}

export interface RequestGuestIdentityVerificationResponse {
  challengeId: string;
  expiresInSeconds: number;
}

export interface ConfirmGuestIdentityVerificationRequest {
  challengeId: string;
  otp: string;
  guestSessionToken?: string;
}

export interface ConfirmGuestIdentityVerificationResponse {
  customerIdentityId: string;
  guestProof: string;
  expiresInSeconds: number;
  guestAccessToken: string;
  guestAccessExpiresInSeconds: number;
}

export interface CustomerIdentityProjectionMessage {
  id: string;
  displayName?: string;
  contactEmail: string;
  emailVerifiedAt?: string;
  isPrimaryForUser: boolean;
  accountLinkedAt?: string;
}

export interface GetMyCustomerIdentityRequest {
  accessCredential: string;
}

export interface GetMyCustomerIdentityResponse {
  primary?: CustomerIdentityProjectionMessage;
}

export interface LinkGuestIdentityToMyAccountRequest {
  accessCredential: string;
  guestProof: string;
}

export interface LinkGuestIdentityToMyAccountResponse {
  customerIdentityId: string;
  userId: string;
  isPrimaryForUser: boolean;
  accountLinkedAt: string;
}

/** Plan iam-guest-order-sync: state values of `GetMyGuestOrderSyncResponse.status`. */
export const GUEST_ORDER_SYNC_STATUS = {
  PENDING: 'PENDING',
  NONE: 'NONE',
} as const;

export type GuestOrderSyncStatus =
  (typeof GUEST_ORDER_SYNC_STATUS)[keyof typeof GUEST_ORDER_SYNC_STATUS];

/** Plan iam-guest-order-sync: stable 409 messages FE branches on. */
export const GUEST_ORDER_SYNC_ERROR = {
  /** A purchase or customer-identity route was called while the sync is pending. */
  REQUIRED: 'GUEST_ORDER_SYNC_REQUIRED',
  /** List or sync was called while no sync is pending. */
  NOT_PENDING: 'GUEST_ORDER_SYNC_NOT_PENDING',
} as const;

/**
 * A signed-in customer account without a primary customer identity (and no pending guest
 * order sync) called a customer-identity route: sign in again so IAM provisions one.
 */
export const CUSTOMER_IDENTITY_REQUIRED = 'CUSTOMER_IDENTITY_REQUIRED';

export interface GetMyGuestOrderSyncRequest {
  accessCredential: string;
}

export interface GetMyGuestOrderSyncResponse {
  status: string;
  guestCustomerIdentityId?: string;
}

export interface SyncMyGuestOrdersRequest {
  accessCredential: string;
  requestId: string;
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

/** DATA-01 (WP-C3): internal, called only by the Experience data-rights job. */
export interface ExportDataSubjectProfileRequest {
  customerIdentityId: string;
}

export interface DataSubjectProfileExport {
  /** JSON document of the customer identity and, when linked, the account profile. */
  dataJson: string;
  /** Verified account email or verified contact email; absent when none is verified. */
  verifiedEmail?: string;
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
  customerIdentityId?: string;
  /** Plan iam-guest-order-sync: no primary yet, a verified guest identity waits for sync. */
  guestOrderSyncPending?: boolean;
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

export interface PublicUserMessage {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  authProvider: string;
  status: string;
  emailVerifiedAt?: string;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
  /** Admin user list only. */
  accountType?: AdminAccountType;
  /** Admin user list only: active role codes. */
  roleCodes?: string[];
}

/** STAFF: an active non-CUSTOMER role. FORMER_STAFF: none active but one revoked. CUSTOMER: never staff. */
export const ADMIN_ACCOUNT_TYPES = [
  'STAFF',
  'FORMER_STAFF',
  'CUSTOMER',
] as const;
export type AdminAccountType = (typeof ADMIN_ACCOUNT_TYPES)[number];

export interface ListUsersRequest {
  pagination: GrpcPaginationRequest;
  status?: string;
  query?: string;
  accountType?: string;
  /** Only users holding this role now (not revoked). */
  roleCode?: string;
}

export interface ListUsersResponse {
  users: PublicUserMessage[];
  pagination: PaginationMeta;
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
}

export interface ProvisionUserResponse {
  userId: string;
  email: string;
  status: string;
  roleCode: string;
  initialPassword: string;
}

export interface ResetUserPasswordRequest {
  userId: string;
  actorUserId: string;
}

export interface ResetUserPasswordResponse {
  userId: string;
  /** One-time temporary password; never log it. */
  temporaryPassword: string;
}

export interface RoleCatalogItemMessage {
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export type ListRolesRequest = Record<string, never>;

export interface ListRolesResponse {
  roles: RoleCatalogItemMessage[];
}

export interface PermissionCatalogItemMessage {
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export type ListPermissionsRequest = Record<string, never>;

export interface ListPermissionsResponse {
  permissions: PermissionCatalogItemMessage[];
}

export interface UserRoleAssignmentItemMessage {
  assignmentId: string;
  roleCode: string;
  roleName: string;
  assignedAt: string;
}

export interface ListUserRolesRequest {
  userId: string;
}

export interface ListUserRolesResponse {
  assignments: UserRoleAssignmentItemMessage[];
}

export interface AssignUserRoleRequest {
  userId: string;
  roleCode: string;
  assignedByUserId: string;
}

export interface AssignUserRoleResponse {
  assignmentId: string;
  roleCode: string;
  assignedAt: string;
}

export interface RevokeUserRoleRequest {
  userId: string;
  roleCode: string;
  reason?: string;
  actorUserId: string;
  expectedAssignmentId?: string;
}

export interface RevokeUserRoleResponse {
  assignmentId: string;
  roleCode: string;
  revokedAt: string;
}

export interface GetUserAuthorizationRequest {
  userId: string;
}

export interface GetUserAuthorizationResponse {
  userId: string;
  status: string;
  roleCodes: string[];
  permissionCodes: string[];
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

export interface SecurityAuditEventItemMessage {
  id: string;
  action: string;
  outcome: string;
  createdAt: string;
  metadataJson: string;
}

export interface ListUserSecurityAuditEventsRequest {
  userId: string;
  pagination: GrpcPaginationRequest;
}

export interface ListUserSecurityAuditEventsResponse {
  events: SecurityAuditEventItemMessage[];
  pagination: PaginationMeta;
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
  updateUserStatus(
    request: UpdateUserStatusRequest,
  ): Promise<UpdateUserStatusResponse>;
  provisionUser(request: ProvisionUserRequest): Promise<ProvisionUserResponse>;
  listRoles(request: ListRolesRequest): Promise<ListRolesResponse>;
  listPermissions(
    request: ListPermissionsRequest,
  ): Promise<ListPermissionsResponse>;
  listUserRoles(request: ListUserRolesRequest): Promise<ListUserRolesResponse>;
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
  listUserSecurityAuditEvents(
    request: ListUserSecurityAuditEventsRequest,
  ): Promise<ListUserSecurityAuditEventsResponse>;
  validateAccessToken(
    request: ValidateAccessTokenRequest,
  ): Promise<AccessPrincipalResponse>;
  checkRoles(
    request: CheckRolesRequest,
  ): Promise<AuthorizationDecisionResponse>;
  checkPermissions(
    request: CheckPermissionsRequest,
  ): Promise<AuthorizationDecisionResponse>;
  requestGuestIdentityVerification(
    request: RequestGuestIdentityVerificationRequest,
  ): Promise<RequestGuestIdentityVerificationResponse>;
  confirmGuestIdentityVerification(
    request: ConfirmGuestIdentityVerificationRequest,
  ): Promise<ConfirmGuestIdentityVerificationResponse>;
  getMyCustomerIdentity(
    request: GetMyCustomerIdentityRequest,
  ): Promise<GetMyCustomerIdentityResponse>;
  linkGuestIdentityToMyAccount(
    request: LinkGuestIdentityToMyAccountRequest,
  ): Promise<LinkGuestIdentityToMyAccountResponse>;
  getMyGuestOrderSync(
    request: GetMyGuestOrderSyncRequest,
  ): Promise<GetMyGuestOrderSyncResponse>;
  syncMyGuestOrders(
    request: SyncMyGuestOrdersRequest,
  ): Promise<LinkGuestIdentityToMyAccountResponse>;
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
  exportDataSubjectProfile(
    request: ExportDataSubjectProfileRequest,
  ): Promise<DataSubjectProfileExport>;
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
