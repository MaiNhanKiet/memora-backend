import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type HttpErrorResponse } from '@app/common';
import type { NextFunction, Request, Response } from 'express';

/** PERSO-045: an attempt with a real 256x288 BMP is about 100 KB; the device limit is 256 KB. */
export const CAPTURE_ATTEMPT_MAX_BODY_BYTES = 300 * 1024;

export const CAPTURE_ATTEMPT_TOO_LARGE = 'CAPTURE_ATTEMPT_TOO_LARGE';

const ATTEMPT_PATH =
  /^\/api\/v1\/fingerprint\/capture-devices\/[^/]+\/attempts\/?$/;

/**
 * Reads the raw body of `POST /api/v1/fingerprint/capture-devices/:deviceCode/attempts`
 * with its own 300 KB limit, so the global 100 KB JSON limit stays unchanged and the
 * Gateway forwards the exact bytes (Operations parses them like an MQTT payload).
 * Must be registered before Nest's body parsers (they skip a request already read).
 * The body is never logged.
 */
export function captureAttemptBodyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method !== 'POST' || !ATTEMPT_PATH.test(req.path)) {
    next();
    return;
  }
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > CAPTURE_ATTEMPT_MAX_BODY_BYTES) {
    req.resume();
    sendTooLarge(req, res);
    return;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  let settled = false;
  const onData = (chunk: Buffer): void => {
    size += chunk.byteLength;
    if (size > CAPTURE_ATTEMPT_MAX_BODY_BYTES) {
      settled = true;
      req.off('data', onData);
      req.resume();
      sendTooLarge(req, res);
      return;
    }
    chunks.push(chunk);
  };
  req.on('data', onData);
  req.once('end', () => {
    if (settled) {
      return;
    }
    settled = true;
    req.body = Buffer.concat(chunks);
    next();
  });
  req.once('error', (error) => {
    if (settled) {
      return;
    }
    settled = true;
    next(error);
  });
}

function sendTooLarge(req: Request, res: Response): void {
  if (res.headersSent) {
    return;
  }
  const raw = req.originalUrl ?? req.url ?? '';
  const queryIndex = raw.indexOf('?');
  const body: HttpErrorResponse = {
    statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
    code: ERROR_CODES.BAD_REQUEST,
    message: CAPTURE_ATTEMPT_TOO_LARGE,
    path: queryIndex < 0 ? raw : raw.slice(0, queryIndex),
    timestamp: new Date().toISOString(),
  };
  res.setHeader('Connection', 'close');
  res.status(HttpStatus.PAYLOAD_TOO_LARGE).json(body);
}
