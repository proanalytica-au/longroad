import type { Device, Geo } from '@longroad/core';
import { safeEqual } from './tokens';

// Link-preview fetchers, crawlers and headless tools must not count as readers.
const BOTS = /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor|curl\/|wget\/|python-|node-fetch|undici|^node$/i;

export interface Visitor {
  device: Device;
  geo: Geo;
  isBot: boolean;
  ip: string;
}

const number = (value: string | null) => (value && Number.isFinite(Number(value)) ? Number(value) : undefined);

function decodeHeader(value: string | null): string | undefined {
  if (!value) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Geo comes from the CDN in front of the server (Cloudflare or Vercel), or from a trusted
 * Longroad proxy running on the publisher's site.
 */
export function visitor(headers: Headers): Visitor {
  const ua = headers.get('user-agent') ?? '';
  const proxySecret = process.env.LONGROAD_PROXY_SECRET;
  const proxied = !!proxySecret && safeEqual(headers.get('x-longroad-proxy') ?? '', proxySecret);
  const read = (...names: string[]) => {
    for (const name of names) {
      const value = headers.get(proxied ? `x-longroad-${name}` : name);
      if (value) return value;
    }
    return null;
  };
  const geo: Geo = proxied
    ? {
        country: read('country') ?? undefined,
        region: read('region') ?? undefined,
        city: decodeHeader(read('city')),
        lat: number(read('lat')),
        lon: number(read('lon')),
      }
    : {
        country: read('cf-ipcountry', 'x-vercel-ip-country') ?? undefined,
        region: read('cf-region-code', 'x-vercel-ip-country-region') ?? undefined,
        city: decodeHeader(read('cf-ipcity', 'x-vercel-ip-city')),
        lat: number(read('cf-iplatitude', 'x-vercel-ip-latitude')),
        lon: number(read('cf-iplongitude', 'x-vercel-ip-longitude')),
      };
  return {
    device: /mobile|android|iphone|ipad|ipod/i.test(ua) ? 'mobile' : 'desktop',
    geo,
    isBot: !ua || BOTS.test(ua),
    ip:
      (proxied && headers.get('x-longroad-ip')) ||
      headers.get('cf-connecting-ip') ||
      headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      'unknown',
  };
}

const windows = new Map<string, { count: number; reset: number }>();

/** Fixed-window limit held in memory. */
export function rateLimit(key: string, limit: number, windowMs = 60_000, now = Date.now()): boolean {
  if (windows.size > 50_000) windows.clear();
  const entry = windows.get(key);
  if (!entry || entry.reset <= now) {
    windows.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  return ++entry.count <= limit;
}

export function publicUrl(request: Request, preferred?: string | null): string {
  const configured = preferred || process.env.LONGROAD_PUBLIC_URL;
  if (configured) return configured.replace(/\/$/, '');
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
  return `${request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${host}`;
}
