import { randomBytes } from 'node:crypto';
import { localTime, type Device } from '@longroad/core';
import { get, run, transaction } from './db';
import { sign, verify } from './tokens';

/** served: chosen by the server. view: rendered. viewable: half on screen for a second (IAB MRC). */
export const EVENT_KINDS = ['view', 'viewable', 'hover', 'click', 'event'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface Impression {
  /** network, zone, advertiser, campaign, ad */
  n: number;
  z: number;
  v: number;
  c: number;
  a: number;
  d: Device;
  co?: string;
  ci?: string;
  p?: string;
  tz: string;
  iat: number;
  id: string;
  /** Preview impressions render and click through but are never counted. */
  pv?: boolean;
}

const HOUR = 3_600_000;
const COUNT_WINDOW: Record<EventKind, number> = {
  view: 24 * HOUR,
  viewable: 24 * HOUR,
  hover: 24 * HOUR,
  event: 24 * HOUR,
  click: 30 * 24 * HOUR,
};

export const issue = (impression: Omit<Impression, 'id' | 'iat'>, now: number) =>
  sign({ ...impression, iat: now, id: randomBytes(9).toString('base64url') }, 'impression');

export const read = (token: string) => verify<Impression>(token, 'impression');

export interface Dimensions {
  network_id: number;
  zone_id: number;
  advertiser_id: number;
  campaign_id: number;
  ad_id: number;
  device: string;
  country?: string;
  city?: string;
}

export function count(kind: string, d: Dimensions, timezone: string, now: number, by = 1) {
  const { date, hour } = localTime(now, timezone);
  run(
    `INSERT INTO stats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET count = count + excluded.count`,
    date,
    hour,
    kind,
    d.network_id,
    d.zone_id,
    d.advertiser_id,
    d.campaign_id,
    d.ad_id,
    d.device,
    d.country ?? '',
    d.city ?? '',
    by,
  );
  if ((kind === 'view' || kind === 'click') && d.campaign_id) {
    const column = kind === 'view' ? 'views' : 'clicks';
    run(
      `INSERT INTO campaign_totals (campaign_id, ${column}) VALUES (?, ?)
       ON CONFLICT DO UPDATE SET ${column} = ${column} + excluded.${column}`,
      d.campaign_id,
      by,
    );
  }
}

let lastPrune = 0;

/** Count one browser event, once per impression. Returns whether it was counted. */
export function record(impression: Impression, kind: EventKind, now = Date.now(), name?: string): boolean {
  if (impression.pv || now - impression.iat > COUNT_WINDOW[kind]) return false;
  return transaction(() => {
    if (now - lastPrune > HOUR) {
      lastPrune = now;
      run('DELETE FROM seen_events WHERE at < ?', now - COUNT_WINDOW.click);
    }
    const stored = kind === 'event' ? `event:${(name ?? '').slice(0, 40).replace(/[^\w.-]/g, '_')}` : kind;
    if (!run('INSERT OR IGNORE INTO seen_events VALUES (?, ?, ?)', impression.id, stored, now).changes) return false;
    count(
      stored,
      {
        network_id: impression.n,
        zone_id: impression.z,
        advertiser_id: impression.v,
        campaign_id: impression.c,
        ad_id: impression.a,
        device: impression.d,
        country: impression.co,
        city: impression.ci,
      },
      impression.tz,
      now,
    );
    if (impression.p && (kind === 'view' || kind === 'click')) {
      run(
        `INSERT INTO page_stats VALUES (?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET count = count + 1`,
        localTime(now, impression.tz).date,
        impression.v,
        impression.c,
        impression.a,
        impression.p,
        kind,
      );
    }
    return true;
  });
}

/** Where a click goes is looked up, never taken from the request, so it cannot be an open redirect. */
export function destination(adId: number): string | null {
  return get<{ click_url: string | null }>('SELECT click_url FROM advertisements WHERE id = ?', adId)?.click_url ?? null;
}
