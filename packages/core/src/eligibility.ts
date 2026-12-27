import { localTime } from './time.js';
import type { Campaign, Delivered, Geo, GeoRule, RequestContext } from './types.js';

const DAY = 86_400_000;
const CATCH_UP_WINDOW = 14 * DAY;

export type Ineligible =
  | 'paused'
  | 'not-started'
  | 'ended'
  | 'impression-cap'
  | 'click-cap'
  | 'pacing'
  | 'day'
  | 'hour'
  | 'geo'
  | 'keyword'
  | 'negative-keyword'
  | 'target'
  | 'frequency';

function expectedViews(c: Campaign, now: number): number | null {
  const start = c.startAt ?? c.createdAt;
  if (c.pacing !== 'even' || !c.impressionTarget || !c.endAt || !start || c.endAt <= start) return null;
  const elapsed = Math.min(1, Math.max(0, (now - start) / (c.endAt - start)));
  return c.impressionTarget * elapsed;
}

function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function geoMatches(rule: GeoRule, geo: Geo): boolean {
  const same = (a?: string, b?: string) => !a || (!!b && a.toLowerCase() === b.toLowerCase());
  if (rule.radiusKm != null && rule.lat != null && rule.lon != null) {
    if (geo.lat == null || geo.lon == null) return false;
    return distanceKm({ lat: rule.lat, lon: rule.lon }, { lat: geo.lat, lon: geo.lon }) <= rule.radiusKm;
  }
  if (!rule.country && !rule.region && !rule.city) return false;
  return same(rule.country, geo.country) && same(rule.region, geo.region) && same(rule.city, geo.city);
}

/** Why a campaign may not serve this request, or null if it may. The dashboard shows the reason. */
export function ineligibility(c: Campaign, ctx: RequestContext, delivered: Delivered): Ineligible | null {
  if (c.paused) return 'paused';
  if (c.startAt && ctx.now < c.startAt) return 'not-started';
  if (c.endAt && ctx.now >= c.endAt) return 'ended';
  if (c.targetType === 'cap' && c.impressionTarget && delivered.views >= c.impressionTarget) return 'impression-cap';
  if (c.clickCap && delivered.clicks >= c.clickCap) return 'click-cap';

  const expected = expectedViews(c, ctx.now);
  // A small head start so a brand new campaign can serve at all.
  if (expected != null && delivered.views >= expected + Math.max(1, c.impressionTarget! * 0.005)) return 'pacing';

  if (c.days.length || c.hourFrom != null || c.hourTo != null) {
    const local = localTime(ctx.now, ctx.timezone);
    if (c.days.length && !c.days.includes(local.weekday)) return 'day';
    const from = c.hourFrom ?? 0;
    const to = c.hourTo ?? 24;
    const inside = from <= to ? local.hour >= from && local.hour < to : local.hour >= from || local.hour < to;
    if (!inside) return 'hour';
  }

  if (c.geo.some((r) => r.mode === 'exclude' && geoMatches(r, ctx.geo))) return 'geo';
  const includes = c.geo.filter((r) => r.mode === 'include');
  if (includes.length && !includes.some((r) => geoMatches(r, ctx.geo))) return 'geo';

  if (c.negativeKeywords.some((k) => ctx.keywords.includes(k))) return 'negative-keyword';
  if (c.keywordExclusive && c.keywords.length && !c.keywords.some((k) => ctx.keywords.includes(k))) return 'keyword';

  for (const [key, allowed] of Object.entries(c.targets)) {
    if (!allowed.includes(ctx.targets[key] ?? '')) return 'target';
  }

  if (c.frequencyCap && (ctx.frequency[c.id] ?? 0) >= c.frequencyCap) return 'frequency';
  return null;
}

/** Share of voice for this request: configured weight, boosted for keyword matches and late delivery. */
export function effectiveWeight(c: Campaign, ctx: RequestContext, delivered: Delivered): number {
  let weight = c.weight;
  if (!c.keywordExclusive && c.keywords.some((k) => ctx.keywords.includes(k))) weight *= 3;
  const expected = expectedViews(c, ctx.now);
  if (expected != null && c.endAt! - ctx.now < CATCH_UP_WINDOW && delivered.views < expected * 0.9) {
    weight *= Math.min(3, expected / Math.max(1, delivered.views));
  }
  return weight;
}
