import { ineligibility, type Ineligible } from '@longroad/core';
import { all, get, type Row } from './db';
import { toCampaign } from './delivery';

const REASONS: Record<Ineligible, string> = {
  paused: 'Paused',
  'not-started': 'Scheduled',
  ended: 'Ended',
  'impression-cap': 'Impression cap reached',
  'click-cap': 'Click cap reached',
  pacing: 'Running, ahead of pace',
  day: 'Off today',
  hour: 'Off at this hour',
  geo: 'Running (geotargeted)',
  keyword: 'Running (keyword pages only)',
  'negative-keyword': 'Running',
  target: 'Running (custom targets only)',
  frequency: 'Running',
};

export interface Status {
  text: string;
  views: number;
  clicks: number;
}

export function campaignStatus(campaign: Row, timezone: string, now = Date.now()): Status {
  const totals = get('SELECT views, clicks FROM campaign_totals WHERE campaign_id = ?', campaign.id);
  const delivered = { views: totals?.views ?? 0, clicks: totals?.clicks ?? 0 };
  if (!get('SELECT 1 FROM placements WHERE campaign_id = ?', campaign.id)) return { text: 'No placements', ...delivered };
  const context = { now, timezone, device: 'desktop' as const, geo: {}, keywords: [], targets: {}, frequency: {} };
  const reason = ineligibility(toCampaign(campaign), context, delivered);
  return { text: reason ? REASONS[reason] : 'Running', ...delivered };
}

/** Campaigns a publisher should look at: ending within a fortnight, or behind their even pace. */
export function needsAttention(now = Date.now()) {
  return all(
    `SELECT c.*, v.name AS advertiser, COALESCE(t.views, 0) AS views FROM campaigns c
     JOIN advertisers v ON v.id = c.advertiser_id LEFT JOIN campaign_totals t ON t.campaign_id = c.id
     WHERE NOT c.paused AND NOT c.archived AND c.end_at > ? ORDER BY c.end_at`,
    new Date(now).toISOString(),
  ).flatMap((c) => {
    const notes: string[] = [];
    const end = Date.parse(c.end_at);
    const start = Date.parse(c.start_at ?? c.created_at);
    if (end - now < 14 * 86_400_000) notes.push(`ends in ${Math.ceil((end - now) / 86_400_000)} days`);
    if (c.impression_target && start < now) {
      const expected = c.impression_target * ((now - start) / (end - start));
      if (c.views < expected * 0.9) notes.push(`behind target: ${c.views} of an expected ${Math.round(expected)} views`);
    }
    return notes.length ? [{ id: c.id as number, name: c.name as string, advertiser: c.advertiser as string, notes }] : [];
  });
}
