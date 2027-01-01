import { json } from 'express';
import type { NextFunction, Request, Response } from 'express';

/** 200 variants with a geometry of a few KB each. */
const VARIANT_BATCH_BODY_LIMIT = '2mb';
const VARIANT_BATCH_PATH = /^\/api\/v1\/admin\/catalog\/variants\/?$/i;

const parseBatch = json({ limit: VARIANT_BATCH_BODY_LIMIT });

/**
 * `POST /api/v1/admin/catalog/variants` with its own limit, so the global 100 KB JSON limit stays
 * unchanged. Must be registered before the body parser of Nest, which skips a body already read.
 */
export function variantBatchBodyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method === 'POST' && VARIANT_BATCH_PATH.test(req.path)) {
    parseBatch(req, res, next);
  } else {
    next();
  }
}
