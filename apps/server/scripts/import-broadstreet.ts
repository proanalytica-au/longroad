/**
 * Copy what a Broadstreet zone is serving into Longroad, using Broadstreet's public zone
 * endpoint in preview mode (so no impressions are recorded).
 *
 *   node import-broadstreet.ts --server https://ads.example.com --token lr_… \
 *        --network my-site --zones 12345:leaderboard,12346:sidebar [--samples 25] [--dry-run] [--live]
 *
 * Only what is being served to this machine right now is visible: paused, future,
 * geotargeted or other-device ads are not, and nor are weights and flight dates. Campaigns
 * are therefore created paused unless you pass --live.
 */
import { api, argument } from './client.ts';

export interface Served {
  ad: string;
  campaign: string;
  name: string;
  image: string;
  href: string;
}

const entities = (s: string) => s.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#039;', "'").replaceAll('&#39;', "'");

/** The response is JavaScript that document.writes each creative. Parsed as text, never run. */
export function parseZone(script: string): Served[] {
  const markup = script.replace(/\\x3C/gi, '<').replace(/\\(['"\\/])/g, '$1').replace(/\\n/g, '\n');
  const found: Served[] = [];
  for (const match of markup.matchAll(/<a\b[^>]*?\bhref="([^"]*)"[^>]*?data-view="[^"]*\/view\/(\d+)\/c(\d+)\/[^"]*"[^>]*>\s*<img\b([^>]*)>/g)) {
    const [, href, ad, campaign, image] = match;
    const attribute = (name: string) => entities(image.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '');
    found.push({ ad, campaign, href: entities(href), image: attribute('src'), name: attribute('data-name') || attribute('alt') || `Ad ${ad}` });
  }
  return found;
}

async function sample(zoneId: string, samples: number) {
  const ads = new Map<string, Served & { seen: number }>();
  let perRequest = 1;
  for (let i = 0; i < samples; i++) {
    const response = await fetch(`https://ad.broadstreetads.com/zdisplay/${zoneId}.js?preview=true&ts=${Date.now()}-${i}`);
    if (!response.ok) throw new Error(`Zone ${zoneId}: Broadstreet answered ${response.status}`);
    const served = parseZone(await response.text());
    perRequest = Math.max(perRequest, served.length);
    for (const ad of served) {
      const key = `${ad.campaign}:${ad.ad}`;
      ads.set(key, { ...ad, seen: (ads.get(key)?.seen ?? 0) + 1 });
    }
  }
  return { ads: [...ads.values()], perRequest };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const zones = (argument('zones') ?? '').split(',').filter(Boolean).map((z) => z.split(':'));
  const samples = Number(argument('samples', '25'));
  if (!zones.length) throw new Error('Pass --zones 12345:leaderboard,12346:sidebar');

  if (dryRun) {
    for (const [id, key = `zone-${id}`] of zones) {
      const { ads, perRequest } = await sample(id, samples);
      console.log(`\n${key} (Broadstreet ${id}): ${ads.length} ads, ${perRequest} shown at once`);
      for (const ad of ads) console.log(`  ${ad.name}  [campaign ${ad.campaign}, seen ${ad.seen}/${samples}]  -> ${ad.href}`);
    }
    return;
  }

  const token = argument('token', process.env.LONGROAD_API_TOKEN);
  const slug = argument('network');
  if (!token || !slug) throw new Error('Pass --token and --network');
  const { list, create, upload } = api(argument('server', 'http://localhost:4400')!, token);
  const network = (await list('networks')).find((n) => n.slug === slug);
  if (!network) throw new Error(`No network with key "${slug}"`);

  const existingZones = await list('zones');
  const campaigns = await list('campaigns');
  const advertisements = await list('advertisements');
  const placements = await list('placements');

  for (const [id, key = `zone-${id}`] of zones) {
    const { ads, perRequest } = await sample(id, samples);
    const zone =
      existingZones.find((z) => z.network_id === network.id && z.key === key) ??
      (await create('zones', { network_id: network.id, key, name: key, ad_count: perRequest }));

    for (const served of ads) {
      const name = `Broadstreet ${served.campaign}: ${slug}`;
      let campaign = campaigns.find((c) => c.name === name);
      let advertiserId: number = campaign?.advertiser_id;
      if (!campaign) {
        // Broadstreet's public output does not name advertisers; rename these afterwards.
        const advertiser = await create('advertisers', { network_id: network.id, name: served.name, notes: `Imported from Broadstreet campaign ${served.campaign}` });
        advertiserId = advertiser.id;
        campaign = await create('campaigns', { advertiser_id: advertiserId, name, paused: !process.argv.includes('--live') });
        campaigns.push(campaign);
      }
      let ad = advertisements.find((a) => a.advertiser_id === advertiserId && a.name === served.name);
      if (!ad) {
        const image = await fetch(served.image);
        if (!image.ok) throw new Error(`Could not download ${served.image}`);
        const stored = await upload(new Uint8Array(await image.arrayBuffer()));
        ad = await create('advertisements', {
          advertiser_id: advertiserId,
          name: served.name,
          image_url: stored.url,
          width: stored.width,
          height: stored.height,
          alt: served.name,
          click_url: /^(https?:|mailto:)/i.test(served.href) ? served.href : null,
        });
        advertisements.push(ad);
      }
      if (!placements.some((p) => p.campaign_id === campaign.id && p.advertisement_id === ad.id && p.zone_id === zone.id)) {
        placements.push(await create('placements', { campaign_id: campaign.id, advertisement_id: ad.id, zone_id: zone.id }));
      }
      console.log(`${key}: ${served.name}`);
    }
  }
}

if (import.meta.main) await main();
