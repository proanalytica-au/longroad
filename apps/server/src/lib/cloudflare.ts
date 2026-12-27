/**
 * Whole-site traffic from Cloudflare's GraphQL Analytics API, stored one row per day because
 * Cloudflare only keeps a limited history. It gives reports their audience context and never
 * changes what Longroad counted itself.
 */
import { localTime, zonedToUtc } from '@longroad/core';
import { all, get, run, type Row } from './db';
import { ValidationError } from './resources';

const ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';
const DAY = 86_400_000;
const BACKFILL_DAYS = 30;

export type Source = 'web-analytics' | 'zone';

export interface Traffic {
  source: Source;
  pageViews: number;
  visits: number;
  /** Days in the range that have data. */
  days: number;
  countries: [name: string, pageViews: number][];
  devices: [name: string, pageViews: number][];
}

/** Web Analytics counts real browsers, so it wins over zone traffic when both are set up. */
export function source(network: Row): Source | null {
  if (network.cloudflare_account_id && network.cloudflare_site_tag) return 'web-analytics';
  return network.cloudflare_zone_id ? 'zone' : null;
}

function hostname(url: unknown): string | undefined {
  try {
    return new URL(String(url)).hostname;
  } catch {
    return undefined;
  }
}

/** The GraphQL query for one network and one time span. */
function query(network: Row, start: string, end: string) {
  const kind = source(network)!;
  const node = kind === 'zone' ? 'httpRequestsAdaptiveGroups' : 'rumPageloadEventsAdaptiveGroups';
  const [country, device] = kind === 'zone' ? ['clientCountryName', 'clientDeviceType'] : ['countryName', 'deviceType'];
  const host = kind === 'zone' ? hostname(network.site_url) : undefined;
  const variables: Record<string, string> = { start, end };
  const filter = ['datetime_geq: $start', 'datetime_lt: $end'];
  if (kind === 'zone') {
    variables.tag = network.cloudflare_zone_id;
    // Successful HTML responses to people, not images, scripts or Cloudflare's own requests.
    filter.push('requestSource: "eyeball"', 'edgeResponseContentTypeName: "html"', 'edgeResponseStatus: 200');
    if (host) {
      variables.host = host;
      filter.push('clientRequestHTTPHost: $host');
    }
  } else {
    variables.tag = network.cloudflare_account_id;
    variables.site = network.cloudflare_site_tag;
    filter.push('siteTag: $site');
  }
  const where = `filter: { ${filter.join(', ')} }`;
  const group = (name: string, dimension: string) =>
    `${name}: ${node}(limit: 10, orderBy: [count_DESC], ${where}) { count dimensions { name: ${dimension} } }`;
  const declarations = ['$tag: string', '$start: Time', '$end: Time', host && '$host: string', kind === 'web-analytics' && '$site: string'];
  const scope = kind === 'zone' ? 'zones(filter: { zoneTag: $tag })' : 'accounts(filter: { accountTag: $tag })';
  return {
    query: `query (${declarations.filter(Boolean).join(', ')}) { viewer { ${scope} {
      total: ${node}(limit: 1, ${where}) { count sum { visits } }
      ${group('countries', country)}
      ${group('devices', device)}
    } } }`,
    variables,
  };
}

async function fetchDay(network: Row, day: string, token: string, request: typeof fetch) {
  const next = new Date(Date.parse(day) + DAY).toISOString().slice(0, 10);
  const at = (date: string) => new Date(zonedToUtc(`${date}T00:00`, network.timezone)).toISOString();
  const response = await request(ENDPOINT, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(query(network, at(day), at(next))),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await response.json().catch(() => null)) as { data?: { viewer: Row }; errors?: { message: string }[] | null } | null;
  const failed = body?.errors?.[0]?.message;
  if (!response.ok || failed || !body?.data) throw new Error(`Cloudflare: ${failed ?? `answered ${response.status}`}`);
  const found = (body.data.viewer.zones ?? body.data.viewer.accounts)?.[0];
  if (!found) throw new Error('Cloudflare: this token cannot see that zone or account');
  const named = (rows: Row[]) => rows.map((r) => [String(r.dimensions.name || 'Unknown'), Number(r.count)]);
  return {
    pageViews: Number(found.total[0]?.count ?? 0),
    visits: Number(found.total[0]?.sum?.visits ?? 0),
    countries: named(found.countries),
    devices: named(found.devices),
  };
}

const errorKey = (networkId: number) => `cloudflare_error:${networkId}`;

export const trafficError = (networkId: number): string | undefined =>
  get('SELECT value FROM settings WHERE key = ?', errorKey(networkId))?.value;

export interface SyncOptions {
  /** How many days back to refresh, today included. Recent days keep changing. */
  days?: number;
  now?: number;
  token?: string;
  request?: typeof fetch;
}

export async function syncTraffic({ days = 3, now = Date.now(), token = process.env.CLOUDFLARE_API_TOKEN, request = fetch }: SyncOptions = {}) {
  if (!token) throw new ValidationError('Set CLOUDFLARE_API_TOKEN on the server to read Cloudflare analytics');
  const results: { network: string; days: number; error?: string }[] = [];
  for (const network of all('SELECT * FROM networks ORDER BY id')) {
    const kind = source(network);
    if (!kind) continue;
    // Nothing stored yet: take as much history as Cloudflare still holds.
    const known = get('SELECT 1 FROM site_traffic WHERE network_id = ? AND source = ?', network.id, kind);
    const wanted = known ? days : Math.max(days, BACKFILL_DAYS);
    const today = Date.parse(localTime(now, network.timezone).date);
    let stored = 0;
    let error: string | undefined;
    for (let back = 0; back < wanted; back++) {
      const day = new Date(today - back * DAY).toISOString().slice(0, 10);
      try {
        const t = await fetchDay(network, day, token, request);
        run(
          'INSERT OR REPLACE INTO site_traffic (network_id, day, source, page_views, visits, countries, devices, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          network.id, day, kind, t.pageViews, t.visits, JSON.stringify(t.countries), JSON.stringify(t.devices), new Date(now).toISOString(),
        );
        stored++;
      } catch (failure) {
        // Running past Cloudflare's retention while backfilling is expected, not a fault.
        if (back < days) error = failure instanceof Error ? failure.message : String(failure);
        break;
      }
    }
    if (error) run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', errorKey(network.id), error.slice(0, 500));
    else run('DELETE FROM settings WHERE key = ?', errorKey(network.id));
    results.push({ network: network.slug, days: stored, ...(error ? { error } : {}) });
  }
  return results;
}

export function trafficSummary(networkId: number, from: string, to: string): Traffic | null {
  const network = get('SELECT * FROM networks WHERE id = ?', networkId);
  const kind = network && source(network);
  if (!kind) return null;
  // Days with no page views are days before measurement started, so they are not counted as covered.
  const rows = all('SELECT * FROM site_traffic WHERE network_id = ? AND source = ? AND day >= ? AND day <= ? AND page_views > 0', networkId, kind, from, to);
  if (!rows.length) return null;
  const merge = (column: 'countries' | 'devices') => {
    const sums = new Map<string, number>();
    for (const row of rows) {
      for (const [name, count] of JSON.parse(row[column]) as [string, number][]) sums.set(name, (sums.get(name) ?? 0) + count);
    }
    return [...sums].sort((a, b) => b[1] - a[1]).slice(0, 10);
  };
  return {
    source: kind,
    pageViews: rows.reduce((sum, r) => sum + r.page_views, 0),
    visits: rows.reduce((sum, r) => sum + r.visits, 0),
    days: rows.length,
    countries: merge('countries'),
    devices: merge('devices'),
  };
}
