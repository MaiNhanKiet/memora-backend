import { lookup, type LookupAddress } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const MAX_REDIRECTS = 3;

/** This machine, private networks and everything else that is not a server on the internet. */
const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  PRIVATE.addSubnet(network, prefix, 'ipv4');
}
/** The only public IPv6 addresses. Those that carry an IPv4 address are left out. */
const PUBLIC_IPV6 = new BlockList();
PUBLIC_IPV6.addSubnet('2000::', 3, 'ipv6');
const TUNNELS = new BlockList();
TUNNELS.addSubnet('2001::', 32, 'ipv6');
TUNNELS.addSubnet('2002::', 16, 'ipv6');

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !PRIVATE.check(address, 'ipv4');
  return PUBLIC_IPV6.check(address, 'ipv6') && !TUNNELS.check(address, 'ipv6');
}

/** An address or a file we do not load. Asking again would not help. */
export class DownloadRefused extends Error {
  override readonly name = 'DownloadRefused';
}

export interface DownloadLimits {
  /** `host:port` of the one server that may be private or use http. */
  readonly trustedHost: string;
  readonly maxBytes: number;
  readonly timeoutMs: number;
}

/**
 * A file from an address another service gave us. Rejects with `DownloadRefused`, or with another
 * error when it can be tried again.
 */
export async function downloadFile(
  address: string,
  limits: DownloadLimits,
): Promise<Buffer> {
  const signal = AbortSignal.timeout(limits.timeoutMs);
  let url = parse(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await open(url, limits.trustedHost, signal);
    const { statusCode = 0, headers } = response;
    if (statusCode >= 300 && statusCode < 400 && headers.location) {
      response.destroy();
      const next = parse(headers.location, url);
      if (next.protocol !== url.protocol) {
        throw new DownloadRefused('Redirect to another scheme');
      }
      url = next;
      continue;
    }
    if (statusCode !== 200) {
      response.destroy();
      throw new Error(`The file server answered ${statusCode}`);
    }
    return readBody(response, limits.maxBytes);
  }
  throw new DownloadRefused('Too many redirects');
}

function parse(address: string, base?: URL): URL {
  try {
    return new URL(address, base);
  } catch {
    throw new DownloadRefused('Not an address');
  }
}

function open(
  url: URL,
  trustedHost: string,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  const isTrusted = url.host === trustedHost;
  const isHttps = url.protocol === 'https:';
  if (!isHttps && !(isTrusted && url.protocol === 'http:')) {
    throw new DownloadRefused('Only https');
  }
  // A literal address is never looked up.
  const literal = url.hostname.replace(/^\[|\]$/g, '');
  if (!isTrusted && isIP(literal) !== 0 && !isPublicAddress(literal)) {
    throw new DownloadRefused('A private address');
  }
  return new Promise((resolve, reject) => {
    (isHttps ? httpsRequest : httpRequest)(url, {
      signal,
      // The address that was checked is the one that is used: a second lookup could answer another.
      lookup: isTrusted ? undefined : publicLookup,
    })
      .on('response', resolve)
      .on('error', reject)
      .end();
  });
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    const refusal =
      error ??
      (addresses.length > 0 &&
      addresses.every((a) => isPublicAddress(a.address))
        ? null
        : new DownloadRefused('A private address'));
    const found: LookupAddress[] = refusal ? [] : addresses;
    if (options.all) callback(refusal, found);
    else callback(refusal, found[0]?.address ?? '', found[0]?.family);
  });
};

async function readBody(
  response: IncomingMessage,
  maxBytes: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = Number(response.headers['content-length'] ?? 0);
  if (size > maxBytes) {
    response.destroy();
    throw new DownloadRefused('Too large');
  }
  size = 0;
  // Leaving the loop closes the connection.
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) throw new DownloadRefused('Too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
