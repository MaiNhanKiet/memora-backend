import type { Request, Response } from 'express';

export type GoogleOAuthStart = {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
  expiresAtMs: number;
  linkIntentId?: string;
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

export type GoogleOAuthModuleOptions = {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  stateTtlSeconds: number;
  stateStore?: GoogleOAuthStateStore;
  linkStateResolver?: GoogleLinkOAuthStateResolver;
};

export type GoogleOAuthRequest = Request & {
  [key: string]: unknown;
  user?: VerifiedGoogleOAuthIdentity;
};
