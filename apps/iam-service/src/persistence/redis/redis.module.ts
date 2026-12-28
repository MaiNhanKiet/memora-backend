import { Module } from '@nestjs/common';
import { RedisGoogleLinkIntentStore } from './google-link-intent.store';
import { RedisGoogleMobileLoginStore } from './google-mobile-login.store';
import { RedisPurposeTokenStore } from './purpose-token.store';
import { RedisRefreshSessionStore } from './refresh-session.store';
import { RedisGuestAccessStore } from './guest-access.store';
import { RedisPendingRegistrationStore } from './pending-registration.store';
import { RedisPhoneProofStore } from './phone-proof.store';
import { RedisMemoryPinResetOtpStore } from './memory-pin-reset-otp.store';
import { RedisService } from './redis.service';

@Module({
  providers: [
    RedisService,
    RedisRefreshSessionStore,
    RedisPurposeTokenStore,
    RedisPendingRegistrationStore,
    RedisPhoneProofStore,
    RedisMemoryPinResetOtpStore,
    RedisGuestAccessStore,
    RedisGoogleLinkIntentStore,
    RedisGoogleMobileLoginStore,
  ],
  exports: [
    RedisMemoryPinResetOtpStore,
    RedisService,
    RedisRefreshSessionStore,
    RedisPurposeTokenStore,
    RedisPendingRegistrationStore,
    RedisPhoneProofStore,
    RedisGuestAccessStore,
    RedisGoogleLinkIntentStore,
    RedisGoogleMobileLoginStore,
  ],
})
export class RedisModule {}
