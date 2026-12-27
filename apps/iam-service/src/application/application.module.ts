import { Module } from '@nestjs/common';
import { SecurityAuditQueueModule } from '../persistence/queue/security-audit-queue.module';
import { RedisModule } from '../persistence/redis/redis.module';
import { RepositoriesModule } from '../repositories/repositories.module';
import { AccessTokenService } from './auth/access-token.service';
import { AuthenticationService } from './auth/authentication.service';
import { GoogleAuthService } from './auth/google-auth.service';
import { GoogleMobileLoginService } from './auth/google-mobile-login.service';
import { GoogleIdTokenVerifier } from './auth/google-id-token.verifier';
import { EMAIL_SENDER } from './auth/email-sender';
import { FirebasePhoneProofVerifier } from './auth/firebase-phone-proof.verifier';
import { MemoryPinResetOtpService } from './auth/memory-pin-reset-otp.service';
import { DeliveryQrOtpService } from './auth/delivery-qr-otp.service';
import { ResendEmailSender } from './auth/resend-email.sender';
import { PasswordHasher } from './auth/password-hasher';
import { PasswordRecoveryService } from './auth/password-recovery.service';
import { PhoneProofService } from './auth/phone-proof.service';
import { PHONE_PROOF_VERIFIER } from './auth/phone-proof.verifier';
import { RegistrationService } from './auth/registration.service';
import { SecurityAuditService } from './auth/security-audit.service';
import { RefreshTokenService } from './auth/refresh-token.service';
import { AuthorizationService } from './authorization/authorization.service';
import { DataSubjectExportService } from './users/data-subject-export.service';
import { GuestAccessService } from './users/guest-access.service';
import { GuestIdentityService } from './users/guest-identity.service';
import { PhoneVerificationService } from './users/phone-verification.service';
import { UsersService } from './users/users.service';
import { CatalogAdminService } from './admin/catalog-admin.service';
import { IamAdminPolicyService } from './admin/iam-admin-policy.service';
import { UserAdminService } from './admin/user-admin.service';
import { UserRoleAdminService } from './admin/user-role-admin.service';

@Module({
  imports: [RepositoriesModule, RedisModule, SecurityAuditQueueModule],
  providers: [
    UsersService,
    DataSubjectExportService,
    GuestAccessService,
    GuestIdentityService,
    PhoneProofService,
    {
      provide: PHONE_PROOF_VERIFIER,
      useClass: FirebasePhoneProofVerifier,
    },
    PhoneVerificationService,
    AuthorizationService,
    PasswordHasher,
    AccessTokenService,
    RefreshTokenService,
    AuthenticationService,
    GoogleIdTokenVerifier,
    GoogleAuthService,
    GoogleMobileLoginService,
    {
      provide: EMAIL_SENDER,
      useClass: ResendEmailSender,
    },
    RegistrationService,
    MemoryPinResetOtpService,
    DeliveryQrOtpService,
    PasswordRecoveryService,
    SecurityAuditService,
    IamAdminPolicyService,
    UserAdminService,
    UserRoleAdminService,
    CatalogAdminService,
  ],
  exports: [
    DataSubjectExportService,
    DeliveryQrOtpService,
    MemoryPinResetOtpService,
    UsersService,
    GuestAccessService,
    GuestIdentityService,
    PhoneVerificationService,
    AuthorizationService,
    AuthenticationService,
    GoogleAuthService,
    GoogleMobileLoginService,
    PasswordHasher,
    RegistrationService,
    PasswordRecoveryService,
    UserAdminService,
    UserRoleAdminService,
    CatalogAdminService,
  ],
})
export class ApplicationModule {}
