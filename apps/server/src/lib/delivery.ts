import { decide, type Campaign, type Candidate, type Delivered, type Rng, type Slot } from '@longroad/core';
import { all, get, transaction, type Row } from './db';
import type { Visitor } from './request';
import { sign, verify } from './tokens';
import { count, issue } from './tracking';

export interface DecideRequest {
  network: string;
  path?: string;
  keywords?: string[];
  targets?: Record<string, string>;
  slots: { id: string; zone: string; count?: number }[];
  exclude?: { campaigns?: number[]; ads?: number[] };
  frequency?: Record<string, number>;
  preview?: string;
}

export interface PreviewToken {
  ad: number;
  zone?: number;
  exp: number;
}

export const previewToken = (ad: number, zone?: number, now = Date.now()) =>
  sign({ ad, zone, exp: now + 30 * 86_400_000 }, 'preview');

export function readPreview(token: string, now = Date.now()): PreviewToken | null {
  const preview = verify<PreviewToken>(token, 'preview');
  return preview && preview.exp > now ? preview : null;
}

export function loadCandidates(zoneIds: number[]) {
  const marks = zoneIds.map(() => '?').join(', ');
  const rows = all(
    `SELECT p.zone_id, p.device, p.weight AS ad_weight, p.advertisement_id, a.advertiser_id,
            c.*, c.id AS campaign_id, t.views, t.clicks
     FROM placements p
     JOIN campaigns c ON c.id = p.campaign_id
     JOIN advertisements a ON a.id = p.advertisement_id
     JOIN advertisers v ON v.id = a.advertiser_id
     LEFT JOIN campaign_totals t ON t.campaign_id = c.id
     WHERE p.zone_id IN (${marks}) AND NOT a.archived AND NOT v.archived`,
    ...zoneIds,
  );
  const campaigns = new Map<number, Campaign>();
  const delivered = new Map<number, Delivered>();
  const advertiserOf = new Map<number, number>();
  const candidates: Candidate[] = rows.map((r) => {
    let campaign = campaigns.get(r.campaign_id);
    if (!campaign) {
      campaign = toCampaign(r, r.campaign_id);
      campaigns.set(campaign.id, campaign);
      delivered.set(campaign.id, { views: r.views ?? 0, clicks: r.clicks ?? 0 });
    }
    advertiserOf.set(r.advertisement_id, r.advertiser_id);
    return { campaign, adId: r.advertisement_id, zoneId: r.zone_id, device: r.device, weight: r.ad_weight };
  });
  return { candidates, delivered, advertiserOf };
}

/** `archived` only tidies the dashboard; like Broadstreet, it does not stop delivery. */
export function toCampaign(r: Row, id: number = r.id): Campaign {
  const json = <T>(value: unknown, fallback: T): T =>
    typeof value === 'string' ? (JSON.parse(value) as T) : ((value as T) ?? fallback);
  return {
    id,
    startAt: r.start_at ? Date.parse(r.start_at) : null,
    endAt: r.end_at ? Date.parse(r.end_at) : null,
    createdAt: r.created_at ? Date.parse(r.created_at) : undefined,
    paused: !!r.paused,
    impressionTarget: r.impression_target,
    targetType: r.target_type ?? 'goal',
    pacing: r.pacing ?? 'asap',
    clickCap: r.click_cap,
    priority: r.priority ?? 'standard',
    weight: r.weight ?? 1,
    repeat: r.repeat ?? 'none',
    keywords: json<string[]>(r.keywords, []),
    keywordExclusive: !!r.keyword_exclusive,
    negativeKeywords: json<string[]>(r.negative_keywords, []),
    days: json<number[]>(r.days, []),
    hourFrom: r.hour_from,
    hourTo: r.hour_to,
    geo: json(r.geo, []) ?? [],
    targets: json(r.targets, {}) ?? {},
    frequencyCap: r.frequency_cap,
  };
}

export interface Creative {
  type: string;
  image?: string;
  mobileImage?: string;
  alt?: string;
  headline?: string;
  body?: string;
  cta?: string;
  video?: string;
  slides?: string[];
  /** Relative path of the sandboxed document for html ads. */
  frame?: string;
  width?: number;
  height?: number;
}

function creative(ad: Row, token: string): Creative {
  const out: Creative = {
    type: ad.type,
    image: ad.image_url ?? undefined,
    mobileImage: ad.mobile_image_url ?? undefined,
    alt: ad.alt ?? undefined,
    headline: ad.headline ?? undefined,
    body: ad.body ?? undefined,
    cta: ad.cta ?? undefined,
    video: ad.video_url ?? undefined,
    slides: ad.slides ? JSON.parse(ad.slides) : undefined,
    frame: ad.type === 'html' ? `creative/${token}` : undefined,
    width: ad.width ?? undefined,
    height: ad.height ?? undefined,
  };
  return out;
}

const keyword = (k: string) => k.trim().toLowerCase().replace(/\s+/g, '-');

/** Choose ads for every slot on a page. */
export function serve(request: DecideRequest, who: Visitor, now = Date.now(), rng?: Rng) {
  const network = get('SELECT * FROM networks WHERE slug = ?', request.network);
  if (!network) return null;

  const zones = new Map(
    all('SELECT * FROM zones WHERE network_id = ? AND NOT archived', network.id).map((z) => [z.key as string, z]),
  );
  const wanted = request.slots.slice(0, 40).filter((s) => zones.has(s.zone));
  const slots: Slot[] = wanted.map((s) => {
    const zone = zones.get(s.zone)!;
    return {
      id: s.id,
      zoneId: zone.id,
      count: Math.min(20, Math.max(1, Math.floor(s.count ?? zone.ad_count ?? 1))),
      allowDuplicates: !!zone.allow_duplicates,
    };
  });

  const preview = request.preview ? readPreview(request.preview, now) : null;
  const { candidates, delivered, advertiserOf } = loadCandidates([...new Set(slots.map((s) => s.zoneId))]);
  const picks = decide({
    slots,
    candidates,
    delivered,
    exclude: { campaigns: request.exclude?.campaigns ?? [], ads: request.exclude?.ads ?? [] },
    context: {
      now,
      timezone: network.timezone,
      device: who.device,
      geo: who.geo,
      keywords: (request.keywords ?? []).slice(0, 50).map(keyword),
      targets: request.targets ?? {},
      frequency: Object.fromEntries(Object.entries(request.frequency ?? {}).map(([k, v]) => [Number(k), Number(v)])),
    },
    rng,
  });

  const counted = !who.isBot && !preview;
  let previewPlaced = false;

  return transaction(() => {
    const result: Record<string, unknown> = {};
    for (const [index, slot] of slots.entries()) {
      const zone = zones.get(wanted[index].zone)!;
      let chosen = picks.get(slot.id)!.map((p) => ({ ad: p.adId, campaign: p.campaign.id, cap: !!p.campaign.frequencyCap }));

      if (preview && !previewPlaced && (preview.zone === undefined || preview.zone === zone.id)) {
        chosen = [{ ad: preview.ad, campaign: 0, cap: false }];
        previewPlaced = true;
      }

      const dimensions = {
        network_id: network.id,
        zone_id: zone.id,
        device: who.device,
        country: who.geo.country,
        city: who.geo.city,
      };
      if (counted) {
        const none = { ...dimensions, advertiser_id: 0, campaign_id: 0, ad_id: 0 };
        count('request', none, network.timezone, now);
        if (chosen.length) count('filled', none, network.timezone, now);
      }

      const ads = chosen.flatMap(({ ad: adId, campaign, cap }) => {
        const ad = get('SELECT * FROM advertisements WHERE id = ?', adId);
        if (!ad) return [];
        const advertiser = advertiserOf.get(adId) ?? ad.advertiser_id;
        if (counted) {
          count('served', { ...dimensions, advertiser_id: advertiser, campaign_id: campaign, ad_id: adId }, network.timezone, now);
        }
        const token = issue(
          {
            n: network.id,
            z: zone.id,
            v: advertiser,
            c: campaign,
            a: adId,
            d: who.device,
            co: who.geo.country,
            ci: who.geo.city,
            p: request.path?.slice(0, 300),
            tz: network.timezone,
            ...(counted ? {} : { pv: true }),
          },
          now,
        );
        return [
          {
            id: adId,
            campaign,
            capped: cap,
            name: ad.name as string,
            token,
            href: ad.click_url ? `c/${token}` : null,
            destination: (ad.click_url as string | null) ?? null,
            ...creative(ad, token),
          },
        ];
      });

      result[slot.id] = {
        zone: {
          key: zone.key,
          display: zone.display,
          rotationMs: zone.rotation_ms,
          animation: zone.animation,
          width: zone.width,
          height: zone.height,
          label: zone.label,
        },
        ads,
      };
    }
    return { slots: result };
  });
}
