import { BadRequestException } from '@nestjs/common';
import {
  isURL,
  registerDecorator,
  type ValidationOptions,
} from 'class-validator';
import { isAllowedMobileRedirectUri } from '../../iam/auth/mobile/google-mobile-links';

/** returnUrl / cancelUrl uses a scheme that is neither http(s) nor in MOBILE_REDIRECT_URIS. */
export const PAYMENT_REDIRECT_URL_NOT_ALLOWED =
  'PAYMENT_REDIRECT_URL_NOT_ALLOWED';

const SCHEME_PATTERN = /^([a-z][a-z0-9+.-]*):\/\//i;

function hasAppScheme(value: string): boolean {
  const scheme = SCHEME_PATTERN.exec(value)?.[1]?.toLowerCase();
  return scheme !== undefined && scheme !== 'http' && scheme !== 'https';
}

/**
 * True when a PayOS return / cancel URL may be used: an http(s) URL (checked by the DTO as before),
 * or an app URI (memora://..., exp://...) matched by the MOBILE_REDIRECT_URIS allowlist.
 */
export function isAllowedPaymentRedirectUrl(
  value: string,
  allowlist: readonly string[],
): boolean {
  return !hasAppScheme(value) || isAllowedMobileRedirectUri(value, allowlist);
}

/** Throws 400 PAYMENT_REDIRECT_URL_NOT_ALLOWED for an app URI outside the allowlist. */
export function assertPaymentRedirectUrlsAllowed(
  body: { readonly returnUrl?: string; readonly cancelUrl?: string },
  allowlist: readonly string[],
): void {
  for (const url of [body.returnUrl, body.cancelUrl]) {
    if (url !== undefined && !isAllowedPaymentRedirectUrl(url, allowlist)) {
      throw new BadRequestException(PAYMENT_REDIRECT_URL_NOT_ALLOWED);
    }
  }
}

/**
 * DTO check for returnUrl / cancelUrl. A URL without an app scheme keeps the former
 * `@IsUrl({ require_tld: false })` rule; an app URI passes here and is checked against the
 * allowlist by assertPaymentRedirectUrlsAllowed in the controller (the allowlist is configuration).
 */
export function IsPaymentRedirectUrl(options?: ValidationOptions) {
  return (target: object, propertyName: string) => {
    registerDecorator({
      name: 'isPaymentRedirectUrl',
      target: target.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be an http(s) URL or an app URI listed in MOBILE_REDIRECT_URIS`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          (hasAppScheme(value) || isURL(value, { require_tld: false })),
      },
    });
  };
}
