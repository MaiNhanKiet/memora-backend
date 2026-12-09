/** Redirect/URL builders for the native (Android) Google login. */

export const MOBILE_LOGIN_UNAVAILABLE = 'MOBILE_LOGIN_UNAVAILABLE';
export const MOBILE_LOGIN_INVALID = 'MOBILE_LOGIN_INVALID';
export const MOBILE_ATTEMPT_INVALID_REASON = 'ATTEMPT_INVALID';
export const MOBILE_REDIRECT_URI_NOT_ALLOWED =
  'MOBILE_REDIRECT_URI_NOT_ALLOWED';
export const MOBILE_REDIRECT_URI_REQUIRED = 'MOBILE_REDIRECT_URI_REQUIRED';

const MOBILE_REDIRECT_URI_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[^\s?#]*$/;
const MOBILE_REDIRECT_URI_MAX_LENGTH = 512;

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

/**
 * True when `uri` is a plain scheme:// URI (no query or fragment) matched by an allowlist entry:
 * exactly, or by prefix for an entry ending in `*`.
 */
export function isAllowedMobileRedirectUri(
  uri: string,
  allowlist: readonly string[],
): boolean {
  if (
    uri.length > MOBILE_REDIRECT_URI_MAX_LENGTH ||
    !MOBILE_REDIRECT_URI_PATTERN.test(uri)
  ) {
    return false;
  }
  return allowlist.some((entry) =>
    entry.endsWith('*') ? uri.startsWith(entry.slice(0, -1)) : uri === entry,
  );
}

/** Mobile login needs at least one way back to the app: the App Link base or an allowlist. */
export function isMobileLoginConfigured(
  base: string | undefined,
  allowlist: readonly string[] | undefined,
): boolean {
  return (
    (typeof base === 'string' && base.length > 0) ||
    (allowlist !== undefined && allowlist.length > 0)
  );
}

/** `${redirectUri}/${attemptId}?code=...` or `?error=...` for an app-chosen target. */
export function mobileRedirectUrl(
  redirectUri: string,
  attemptId: string,
  params: { code: string } | { error: string },
): string {
  const url = new URL(redirectUri);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${encodeURIComponent(attemptId)}`;
  if ('code' in params) {
    url.searchParams.set('code', params.code);
  } else {
    url.searchParams.set('error', params.error);
  }
  return url.toString();
}

/**
 * Where the login result goes: the attempt's own target while it is still allowlisted, otherwise
 * the App Link base when the attempt chose none. `undefined` when there is nowhere safe to go.
 */
export function mobileResultUrl(input: {
  attemptId: string;
  attemptRedirectUri: string | undefined;
  base: string | undefined;
  allowlist: readonly string[];
  params: { code: string } | { error: string };
}): string | undefined {
  const { attemptId, attemptRedirectUri, base, allowlist, params } = input;
  if (attemptRedirectUri !== undefined && attemptRedirectUri.length > 0) {
    return isAllowedMobileRedirectUri(attemptRedirectUri, allowlist)
      ? mobileRedirectUrl(attemptRedirectUri, attemptId, params)
      : undefined;
  }
  return typeof base === 'string' && base.length > 0
    ? mobileAppLinkUrl(base, attemptId, params)
    : undefined;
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
