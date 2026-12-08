import type { Request, Response } from 'express';

export type GoogleOAuthStart = {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
  expiresAtMs: number;
  linkIntentId?: string;
  /** Native (Android) login attempt bound by GET /auth/google?attemptId. */
  mode?: 'mobile';
  attemptId?: string;
};

export type VerifiedGoogleOAuthIdentity = {
  idToken: string;
};

export interface GoogleOAuthStateStore {
  save(request: Request, response: Response, start: GoogleOAuthStart): void;
  consume(request: Request, response: Response): GoogleOAuthStart | null;
  clear(response: Response): void;
}

/** Server-side, single-use state for the Google LINK flow only. */
export interface GoogleLinkOAuthStateResolver {
  consume(
    state: string,
  ): Promise<{ codeVerifier: string; linkIntentId: string } | null>;
}

/**
 * Validates a mobile login attempt at the start of the OAuth redirect.
 * Resolves when the attempt is live; throws otherwise.
 */
export type GoogleMobileAttemptVerifier = (attemptId: string) => Promise<void>;

export type GoogleOAuthModuleOptions = {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  stateTtlSeconds: number;
  stateStore?: GoogleOAuthStateStore;
  linkStateResolver?: GoogleLinkOAuthStateResolver;
  mobileAttemptVerifier?: GoogleMobileAttemptVerifier;
};

export type GoogleOAuthRequest = Request & {
  [key: string]: unknown;
  user?: VerifiedGoogleOAuthIdentity;
};
