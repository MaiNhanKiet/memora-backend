/** Redirect/URL builders for the native (Android) Google login. */

export const MOBILE_LOGIN_UNAVAILABLE = 'MOBILE_LOGIN_UNAVAILABLE';
export const MOBILE_LOGIN_INVALID = 'MOBILE_LOGIN_INVALID';
export const MOBILE_ATTEMPT_INVALID_REASON = 'ATTEMPT_INVALID';

export const MOBILE_ATTEMPT_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

/** `${base}/auth/${attemptId}?code=...` or `?error=...`. */
export function mobileAppLinkUrl(
  base: string,
  attemptId: string,
  params: { code: string } | { error: string },
): string {
  const url = new URL(`${base}/auth/${encodeURIComponent(attemptId)}`);
  if ('code' in params) {
    url.searchParams.set('code', params.code);
  } else {
    url.searchParams.set('error', params.error);
  }
  return url.toString();
}

/** `${base}/auth/error?reason=ATTEMPT_INVALID` (no attempt to address). */
export function mobileAppLinkAttemptInvalidUrl(base: string): string {
  const url = new URL(`${base}/auth/error`);
  url.searchParams.set('reason', MOBILE_ATTEMPT_INVALID_REASON);
  return url.toString();
}

/**
 * Public Gateway URL that starts the browser OAuth hop. Derived from the
 * configured Google callback URL (`.../auth/google/callback`).
 */
export function mobileAuthorizationUrl(
  googleCallbackUrl: string,
  attemptId: string,
): string {
  const url = new URL(googleCallbackUrl);
  url.pathname = url.pathname.replace(/\/callback\/?$/, '');
  url.search = '';
  url.hash = '';
  url.searchParams.set('attemptId', attemptId);
  return url.toString();
}

/** Maps the Web failure code to the code the app receives. */
export function toMobileFailureCode(webCode: string): string {
  switch (webCode) {
    case 'google_cancelled':
    case 'oauth_denied':
      return 'ACCESS_DENIED';
    case 'account_unavailable':
      return 'ACCOUNT_LOCKED';
    case 'email_already_registered':
    case 'google_email_already_registered':
    case 'google_account_in_use':
    case 'google_already_linked':
      return 'EMAIL_LINK_REQUIRED';
    default:
      return webCode.toUpperCase();
  }
}
