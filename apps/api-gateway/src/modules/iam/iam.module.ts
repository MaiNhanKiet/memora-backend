import { Module, ServiceUnavailableException } from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  AnyPermissionsGuard,
  AuthorizationModule,
  PermissionsGuard,
  RolesGuard,
} from '@app/auth';
import {
  GoogleOAuthMobileAttemptInvalidException,
  GoogleOAuthModule,
  SignedCookieOAuthStateStore,
} from '@app/auth/google-oauth';
import type { CookieSameSite } from '@app/config';
import { AuthCookieService } from './auth/cookies/auth-cookie.service';
import { AuthController } from './auth/controllers/auth.controller';
import { GuestIdentityController } from './guest-identity/controllers/guest-identity.controller';
import { MeController } from './me/controllers/me.controller';
import { GoogleOAuthController } from './auth/controllers/google-oauth.controller';
import { GoogleOAuthMobileStartFilter } from './auth/filters/google-oauth-mobile-start.filter';
import { GoogleOAuthRedirectFilter } from './auth/filters/google-oauth-redirect.filter';
import { GoogleMobileAuthController } from './auth/controllers/google-mobile-auth.controller';
import {
  MOBILE_ATTEMPT_ID_PATTERN,
  MOBILE_LOGIN_UNAVAILABLE,
  isMobileLoginConfigured,
} from './auth/mobile/google-mobile-links';
import { GuestRoutePolicyCheck } from './auth/guards/guest-route-policy.check';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { HttpPrincipalResolver } from './authorization/http-principal.resolver';
import { IamGrpcPermissionResolver } from './authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from './clients/iam-clients.module';
import { IamGrpcClient } from './clients/iam-grpc.client';
import { PermissionManagementController } from './permission-management/controllers/permission-management.controller';
import { RoleManagementController } from './role-management/controllers/role-management.controller';
import { UserManagementController } from './user-management/controllers/user-management.controller';
import { AuditModule as PlatformAuditModule } from '../platform/audit/audit.module';
import { OrderingModule } from '../ordering/ordering.module';

@Module({
  imports: [
    DiscoveryModule,
    IamClientsModule,
    // User security events are read from platform.audit_logs (plan platform-audit B4).
    PlatformAuditModule,
    // GET /identities/me/guest-orders reads Commerce orders (plan iam-guest-order-sync).
    OrderingModule,
    AuthorizationModule.forRoot({
      principalResolver: HttpPrincipalResolver,
      permissionResolver: IamGrpcPermissionResolver,
      imports: [IamClientsModule],
    }),
    GoogleOAuthModule.forRootAsync({
      imports: [ConfigModule, IamClientsModule],
      inject: [ConfigService, IamGrpcClient],
      useFactory: (configService: ConfigService, iam: IamGrpcClient) => {
        const enabled =
          configService.get<boolean>('apiGateway.googleOAuthEnabled') === true;
        const sameSite = configService.getOrThrow<CookieSameSite>(
          'apiGateway.cookieSameSite',
        );
        const nodeEnv = configService.getOrThrow<string>('apiGateway.nodeEnv');
        const domain = configService.get<string>('apiGateway.cookieDomain');
        if (!enabled) {
          return {
            enabled: false,
            clientId: 'disabled',
            clientSecret: 'disabled-secret',
            callbackUrl: 'http://127.0.0.1/disabled',
            stateTtlSeconds: 600,
          };
        }
        return {
          enabled: true,
          clientId: configService.getOrThrow<string>(
            'apiGateway.googleClientId',
          ),
          clientSecret: configService.getOrThrow<string>(
            'apiGateway.googleClientSecret',
          ),
          callbackUrl: configService.getOrThrow<string>(
            'apiGateway.googleCallbackUrl',
          ),
          stateTtlSeconds: configService.getOrThrow<number>(
            'apiGateway.googleOAuthStateTtlSeconds',
          ),
          // Server-side single-use state for the LINK flow only (BFF clients).
          linkStateResolver: {
            consume: async (state: string) => {
              const saved = await iam.consumeGoogleLinkOAuthState(state);
              return {
                codeVerifier: saved.codeVerifier,
                linkIntentId: saved.intentId,
              };
            },
          },
          // Native login: the attempt must be live before the browser hop.
          mobileAttemptVerifier: async (attemptId: string) => {
            if (
              !isMobileLoginConfigured(
                configService.get<string | undefined>(
                  'apiGateway.mobileAppLinkBaseUrl',
                ),
                configService.get<string[]>('apiGateway.mobileRedirectUris'),
              )
            ) {
              throw new ServiceUnavailableException(MOBILE_LOGIN_UNAVAILABLE);
            }
            if (
              !MOBILE_ATTEMPT_ID_PATTERN.test(attemptId) ||
              !(await iam.isGoogleMobileAttemptLive(attemptId))
            ) {
              throw new GoogleOAuthMobileAttemptInvalidException();
            }
          },
          stateStore: new SignedCookieOAuthStateStore({
            cookieName: configService.getOrThrow<string>(
              'apiGateway.googleOAuthStateCookieName',
            ),
            secret: configService.getOrThrow<string>(
              'apiGateway.googleOAuthStateSecret',
            ),
            cookie: {
              path: configService.getOrThrow<string>('apiGateway.cookiePath'),
              sameSite,
              secure: nodeEnv === 'production' || sameSite === 'none',
              ...(domain === undefined ? {} : { domain }),
            },
          }),
        };
      },
    }),
  ],
  controllers: [
    AuthController,
    MeController,
    GuestIdentityController,
    GoogleOAuthController,
    GoogleMobileAuthController,
    UserManagementController,
    RoleManagementController,
    PermissionManagementController,
  ],
  providers: [
    AuthCookieService,
    GoogleOAuthRedirectFilter,
    GoogleOAuthMobileStartFilter,
    JwtAuthGuard,
    GuestRoutePolicyCheck,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AnyPermissionsGuard,
    },
  ],
})
export class IamModule {}
