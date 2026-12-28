export const TEMPLATE_ASSET_PROBE = Symbol('TEMPLATE_ASSET_PROBE');

/**
 * Outbound port that checks a template 3D asset is served before the template
 * is published. An implementation may decline to probe a URL it does not trust
 * (for example another host) and then reports it as reachable.
 */
export interface TemplateAssetProbe {
  isReachable(url: string): Promise<boolean>;
}
