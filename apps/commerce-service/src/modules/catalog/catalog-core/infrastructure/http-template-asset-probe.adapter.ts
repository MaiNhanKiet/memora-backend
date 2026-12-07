import { Inject, Injectable, Logger } from '@nestjs/common';
import { CATALOG_CDN_BASE_URL } from '../application/catalog.mapper';
import type { TemplateAssetProbe } from '../application/template-asset-probe';

const PROBE_TIMEOUT_MS = 2000;
const MAX_REDIRECTS = 3;

/**
 * HEAD probe for template assets. It only calls the configured CDN host (an
 * admin-supplied absolute URL on another host is not requested, so the probe
 * cannot be pointed at internal addresses) and follows redirects only inside
 * that host.
 */
@Injectable()
export class HttpTemplateAssetProbe implements TemplateAssetProbe {
  private readonly logger = new Logger(HttpTemplateAssetProbe.name);

  constructor(
    @Inject(CATALOG_CDN_BASE_URL) private readonly cdnBaseUrl: string,
  ) {}

  async isReachable(url: string): Promise<boolean> {
    let target: URL;
    let allowedHost: string;
    try {
      target = new URL(url);
      allowedHost = new URL(this.cdnBaseUrl).host;
    } catch {
      return false;
    }
    if (target.host !== allowedHost) return true;

    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const response = await fetch(target, {
          method: 'HEAD',
          redirect: 'manual',
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) return false;
          const next = new URL(location, target);
          if (next.host !== allowedHost) return false;
          target = next;
          continue;
        }
        return response.status >= 200 && response.status < 300;
      }
      return false;
    } catch (error: unknown) {
      this.logger.warn(
        `Template asset probe failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return false;
    }
  }
}
