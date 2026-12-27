/** Fill a server with fictional demo data for examples/next-site. */
import { api, argument } from './client.ts';

const server = argument('server', process.env.LONGROAD_URL ?? 'http://localhost:4400')!;
const token = argument('token', process.env.LONGROAD_API_TOKEN);
const site = argument('site', 'http://localhost:4500')!;
if (!token) throw new Error('Pass --token or set LONGROAD_API_TOKEN');
const { list, create } = api(server, token);

if ((await list('networks')).some((n) => n.slug === 'demo')) {
  console.log('The demo network already exists.');
  process.exit(0);
}

const network = await create('networks', { name: 'Example Gazette', slug: 'demo', timezone: 'Australia/Sydney', site_url: site });

const zones: Record<string, any> = {};
for (const [key, name, extra] of [
  ['skin', 'Background skin', { width: 1920, height: 1080 }],
  ['leaderboard', 'Leaderboard', { width: 1068, height: 300, display: 'rotation', ad_count: 2, rotation_ms: 5000 }],
  ['in-article', 'In-article strip', { width: 728, height: 90, label: 'Advertisement' }],
  ['sponsored', 'Sponsored story', {}],
  ['current-issue', 'Current issue', {}],
  ['sidebar', 'Sidebar squares', { ad_count: 2, max_campaigns: 4 }],
  ['widget', 'HTML5 unit', { width: 300, height: 250 }],
  ['footer', 'Sticky footer', { width: 728, height: 90 }],
] as const) {
  zones[key] = await create('zones', { network_id: network.id, key, name, ...extra });
}

async function campaign(advertiser: string, ad: object, zoneKeys: string[], options: object = {}) {
  const owner = await create('advertisers', { network_id: network.id, name: advertiser });
  const creative = await create('advertisements', { advertiser_id: owner.id, click_url: 'https://example.com/', ...ad });
  const run = await create('campaigns', { advertiser_id: owner.id, name: `${advertiser}: ${(ad as any).name}`, ...options });
  for (const key of zoneKeys) await create('placements', { campaign_id: run.id, advertisement_id: creative.id, zone_id: zones[key].id });
}

const image = (name: string, file: string, width: number, height: number) => ({ name, image_url: `${site}/creatives/${file}.svg`, width, height, alt: name });

await campaign('Northwind Freight', image('Overnight leaderboard', 'leader-north', 1068, 300), ['leaderboard'], { weight: 1.5 });
await campaign('Kite Systems', image('Sensors leaderboard', 'leader-kite', 1068, 300), ['leaderboard']);
await campaign('Harbour Expo', image('Page takeover', 'skin', 1920, 1080), ['skin'], { priority: 'sponsorship' });
await campaign('Harbour Expo Footer', image('Register strip', 'footer', 728, 90), ['footer']);
await campaign('Acme Tools', image('Hangar strip', 'strip-a', 728, 90), ['in-article']);
await campaign('Bluegum Training', image('Autumn square', 'square-a', 600, 600), ['sidebar']);
await campaign('Cinder Coffee', image('Night shift square', 'square-b', 600, 600), ['sidebar']);
await campaign('Delta Print', image('Print square', 'square-c', 600, 600), ['sidebar']);
await campaign('Example Gazette', { ...image('Autumn issue', 'cover', 600, 780), click_url: `${site}/creatives/cover.svg` }, ['current-issue'], { priority: 'remnant' });
await campaign(
  'Saltbush Marine',
  { name: 'Shipyard story', type: 'native', headline: 'Inside the new shipyard', body: 'How one yard cut hull assembly time by a third.', cta: 'Read the story', image_url: `${site}/creatives/square-b.svg` },
  ['sponsored'],
);
await campaign(
  'Fernleaf',
  {
    name: 'Animated tree',
    type: 'html',
    width: 300,
    height: 250,
    html: '<a href="%%CLICK_URL%%" style="display:flex;width:300px;height:250px;align-items:center;justify-content:center;background:#166534;color:#fff;font:700 24px sans-serif;text-decoration:none">Plant a tree today</a>',
  },
  ['widget'],
);

console.log('Demo data created.');
