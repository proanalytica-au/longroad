import { decide, localTime, seededRng } from '@longroad/core';
import { get, run, transaction, type Row } from './db';
import { loadCandidates } from './delivery';
import type { Visitor } from './request';
import { count } from './tracking';

/**
 * Email clients run no JavaScript, so a newsletter zone is an image URL and a link URL.
 * The choice for (zone, seed, position) is stored, so the click always matches the image shown.
 */
export interface Placement {
  ad_id: number;
  campaign_id: number;
  advertiser_id: number;
  image_url: string | null;
  click_url: string | null;
  name: string;
  alt: string | null;
  zone: Row;
}

export function staticPlacement(zoneId: number, position: number, seed: string | null, now = Date.now()): Placement | null {
  const zone = get(
    `SELECT z.*, n.timezone FROM zones z JOIN networks n ON n.id = z.network_id WHERE z.id = ? AND NOT z.archived`,
    zoneId,
  );
  if (!zone || !Number.isInteger(position) || position < 0 || position > 50) return null;
  const key = (seed || localTime(now, zone.timezone).date).slice(0, 100);

  const stored = () =>
    get(
      `SELECT s.ad_id, s.campaign_id, a.advertiser_id, a.image_url, a.click_url, a.name, a.alt
       FROM static_choices s JOIN advertisements a ON a.id = s.ad_id
       WHERE s.zone_id = ? AND s.seed = ? AND s.pos = ?`,
      zoneId,
      key,
      position,
    );
  let choice = stored();
  if (!choice) {
    const { candidates, delivered } = loadCandidates([zoneId]);
    const picks = decide({
      // One slot holding every eligible ad gives a shuffled running order for this seed.
      slots: [{ id: 'email', zoneId, count: 50, allowDuplicates: !!zone.allow_duplicates }],
      candidates: candidates.sort((a, b) => a.campaign.id - b.campaign.id || a.adId - b.adId),
      delivered,
      context: { now, timezone: zone.timezone, device: 'desktop', geo: {}, keywords: [], targets: {}, frequency: {} },
      rng: seededRng(`${zoneId}:${key}`),
    }).get('email')!;
    if (!picks.length) return null;
    // Positions beyond the number of ads wrap around to the first.
    const pick = picks[position % picks.length];
    run('INSERT OR IGNORE INTO static_choices VALUES (?, ?, ?, ?, ?, ?)', zoneId, key, position, pick.adId, pick.campaign.id, now);
    choice = stored()!;
  }
  return { ...(choice as Omit<Placement, 'zone'>), zone };
}

export function countStatic(
  placement: Placement,
  kind: 'view' | 'click',
  who: Visitor,
  now = Date.now(),
) {
  // Mail providers fetch images through their own proxies, which are real opens.
  transaction(() =>
    count(
      kind,
      {
        network_id: placement.zone.network_id,
        zone_id: placement.zone.id,
        advertiser_id: placement.advertiser_id,
        campaign_id: placement.campaign_id,
        ad_id: placement.ad_id,
        device: 'email',
        country: who.geo.country,
      },
      placement.zone.timezone,
      now,
    ),
  );
}
