import { Module } from '@nestjs/common';
import { RedisGoogleLinkIntentStore } from './google-link-intent.store';
import { RedisGoogleMobileLoginStore } from './google-mobile-login.store';
import { RedisPurposeTokenStore } from './purpose-token.store';
import { RedisRefreshSessionStore } from './refresh-session.store';
import { RedisGuestAccessStore } from './guest-access.store';
import { RedisGuestIdentityStore } from './guest-identity.store';
import { RedisRegistrationOtpStore } from './registration-otp.store';
import { RedisMemoryPinResetOtpStore } from './memory-pin-reset-otp.store';
import { RedisService } from './redis.service';

@Module({
  providers: [
    RedisService,
    RedisRefreshSessionStore,
    RedisPurposeTokenStore,
    RedisRegistrationOtpStore,
    RedisMemoryPinResetOtpStore,
    RedisGuestIdentityStore,
    RedisGuestAccessStore,
    RedisGoogleLinkIntentStore,
    RedisGoogleMobileLoginStore,
  ],
  exports: [
    RedisMemoryPinResetOtpStore,
    RedisService,
    RedisRefreshSessionStore,
    RedisPurposeTokenStore,
    RedisRegistrationOtpStore,
    RedisGuestIdentityStore,
    RedisGuestAccessStore,
    RedisGoogleLinkIntentStore,
    RedisGoogleMobileLoginStore,
  ],
})
export class RedisModule {}
