import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { GOOGLE_OAUTH_REQUEST } from './constants/google-oauth.constants';
import { GoogleOAuthMobileAttemptInvalidException } from './mobile-attempt-invalid.exception';
import type {
  GoogleLinkOAuthStateResolver,
  GoogleMobileAttemptVerifier,
  GoogleOAuthRequest,
  GoogleOAuthStart,
  GoogleOAuthStateStore,
} from './interfaces/google-oauth.interfaces';
import { createGoogleOAuthStart } from './oauth-start';
import { sameCredential } from './same-credential';

export type GoogleOAuthActivation =
  { phase: 'start'; start: GoogleOAuthStart } | { phase: 'callback' };

export async function resolveGoogleOAuthActivation(
  request: GoogleOAuthRequest,
  response: Response,
  states: GoogleOAuthStateStore,
  ttlSeconds: number,
  linkStates?: GoogleLinkOAuthStateResolver,
  mobileVerifier?: GoogleMobileAttemptVerifier,
): Promise<GoogleOAuthActivation> {
  const query = queryOf(request);

  if (typeof query.error === 'string' && query.error.length > 0) {
    // A cancelled/denied mobile login must still reach the app: read the
    // signed state first (consume also clears it), then fail as before.
    bindMobileFromErrorState(request, response, states, query.state);
    throw new ForbiddenException(
      query.error === 'access_denied'
        ? 'Google sign-in was cancelled'
        : 'Google sign-in was denied',
    );
  }

  const code = query.code;
  if (code === undefined || code.length === 0) {
    const attemptId = query.attemptId;
    const mobile = attemptId !== undefined && attemptId.length > 0;
    if (mobile) {
      if (mobileVerifier === undefined) {
        throw new GoogleOAuthMobileAttemptInvalidException();
      }
      await mobileVerifier(attemptId);
    }
    const start: GoogleOAuthStart = {
      ...createGoogleOAuthStart(ttlSeconds),
      ...(mobile ? { mode: 'mobile' as const, attemptId } : {}),
    };
    request[GOOGLE_OAUTH_REQUEST.START] = start;
    states.save(request, response, start);
    return { phase: 'start', start };
  }

  const saved = states.consume(request, response);
  const presentedState = query.state;
  const hasPresented =
    presentedState !== undefined && presentedState.length > 0;
  if (
    saved !== null &&
    hasPresented &&
    sameCredential(saved.state, presentedState)
  ) {
    return acceptCookieState(request, saved);
  }

  // Cookie missing or not matching: only a server-side LINK record may be
  // used. Login starts never exist there, so login stays cookie-only.
  if (linkStates !== undefined && hasPresented) {
    const link = await consumeLinkState(linkStates, presentedState);
    if (link !== null) {
      request[GOOGLE_OAUTH_REQUEST.CODE_VERIFIER] = link.codeVerifier;
      request[GOOGLE_OAUTH_REQUEST.LINK_INTENT_ID] = link.linkIntentId;
      return { phase: 'callback' };
    }
  }
  throw new UnauthorizedException('Google sign-in state is invalid');
}

async function consumeLinkState(
  linkStates: GoogleLinkOAuthStateResolver,
  state: string,
): Promise<{ codeVerifier: string; linkIntentId: string } | null> {
  try {
    const link = await linkStates.consume(state);
    if (
      link === null ||
      link.codeVerifier.length === 0 ||
      link.linkIntentId.length === 0
    ) {
      return null;
    }
    return link;
  } catch {
    // Same failure as an unknown state; never echo state or verifier.
    return null;
  }
}

function acceptCookieState(
  request: GoogleOAuthRequest,
  saved: GoogleOAuthStart,
): GoogleOAuthActivation {
  request[GOOGLE_OAUTH_REQUEST.CODE_VERIFIER] = saved.codeVerifier;
  if (typeof saved.linkIntentId === 'string' && saved.linkIntentId.length > 0) {
    request[GOOGLE_OAUTH_REQUEST.LINK_INTENT_ID] = saved.linkIntentId;
  }
  if (
    saved.mode === 'mobile' &&
    typeof saved.attemptId === 'string' &&
    saved.attemptId.length > 0
  ) {
    request[GOOGLE_OAUTH_REQUEST.MOBILE_ATTEMPT_ID] = saved.attemptId;
  }
  return { phase: 'callback' };
}

function bindMobileFromErrorState(
  request: GoogleOAuthRequest,
  response: Response,
  states: GoogleOAuthStateStore,
  presentedState: string | undefined,
): void {
  try {
    const saved = states.consume(request, response);
    if (
      saved !== null &&
      saved.mode === 'mobile' &&
      typeof saved.attemptId === 'string' &&
      saved.attemptId.length > 0 &&
      presentedState !== undefined &&
      sameCredential(saved.state, presentedState)
    ) {
      request[GOOGLE_OAUTH_REQUEST.MOBILE_ATTEMPT_ID] = saved.attemptId;
    }
  } catch {
    // Missing, tampered or expired state: keep the safe Web failure.
  }
}

/** Mobile attempt id carried by a verified OAuth state, if any. */
export function readGoogleMobileAttemptId(
  request: Request,
): string | undefined {
  const value = (request as GoogleOAuthRequest)[
    GOOGLE_OAUTH_REQUEST.MOBILE_ATTEMPT_ID
  ];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function readGoogleLinkIntentId(request: Request): string | undefined {
  const value = (request as GoogleOAuthRequest)[
    GOOGLE_OAUTH_REQUEST.LINK_INTENT_ID
  ];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function queryOf(request: Request): Record<string, string> {
  const query = request.query;
  if (typeof query !== 'object' || query === null) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}
