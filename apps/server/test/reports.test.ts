import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { source, syncTraffic, trafficError, trafficSummary } from '@/lib/cloudflare';
import { save } from '@/lib/crud';
import { get, openDatabase, run, useDatabase } from '@/lib/db';
import { storeImage } from '@/lib/media';
import { reportPdf } from '@/lib/pdf';
import { period } from '@/lib/reports';
import { runDueReports } from '@/lib/schedules';
import { thumbnail } from '@/lib/thumbnail';

const NOW = Date.parse('2026-03-10T02:00:00Z');
const RANGE = { from: '2026-03-01', to: '2026-03-10' };

// One-pixel images in each upload format.
const IMAGES = {
  png: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  gif: 'R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==',
  webp: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
};

let ids: { network: number; zone: number; advertiser: number; ad: number };

beforeEach(() => {
  process.env.LONGROAD_SECRET = 'test-secret';
  process.env.LONGROAD_DATA_DIR = mkdtempSync(join(tmpdir(), 'longroad-'));
  useDatabase(openDatabase(':memory:'));
  const network = save('networks', { name: 'Site', slug: 'site', timezone: 'Australia/Sydney', site_url: 'https://site.example/', cloudflare_zone_id: 'zone123' }).id;
  const zone = save('zones', { network_id: network, name: 'Top', key: 'top' }).id;
  const advertiser = save('advertisers', { network_id: network, name: 'Acme 東京' }).id;
  const image = storeImage(Buffer.from(IMAGES.png, 'base64'));
  const ad = save('advertisements', { advertiser_id: advertiser, name: 'Banner', click_url: 'https://acme.example/', image_url: image.url }).id;
  for (const [kind, count] of [['view', 200], ['viewable', 150], ['click', 3]] as const) {
    run("INSERT INTO stats VALUES ('2026-03-05', 10, ?, ?, ?, ?, 1, ?, 'desktop', 'AU', '', ?)", kind, network, zone, advertiser, ad, count);
  }
  ids = { network, zone, advertiser, ad };
});

const pages = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;

describe('PDF reports', () => {
  it('makes a report for one advertisement and for an advertiser', async () => {
    for (const filter of [{ ad: ids.ad }, { advertiser: ids.advertiser }]) {
      const pdf = await reportPdf({ ...RANGE, ...filter }, NOW);
      expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pages(pdf.bytes)).toBeGreaterThanOrEqual(1);
      expect(pdf.filename).toMatch(/^(banner|acme)-2026-03-01-to-2026-03-10\.pdf$/);
    }
  });

  it('runs onto further pages for a long report without adding blank ones', async () => {
    for (let i = 0; i < 12; i++) {
      const ad = save('advertisements', { advertiser_id: ids.advertiser, name: `Extra ${i}`, image_url: 'https://elsewhere.example/a.png' }).id;
      run("INSERT INTO stats VALUES ('2026-03-06', 1, 'view', ?, ?, ?, 1, ?, 'mobile', 'NZ', '', 5)", ids.network, ids.zone, ids.advertiser, ad);
    }
    const pdf = await reportPdf({ ...RANGE, advertiser: ids.advertiser }, NOW);
    expect(pages(pdf.bytes)).toBeGreaterThan(1);
    expect(pages(pdf.bytes)).toBeLessThanOrEqual(3);
  });

  it('draws every upload format and never fetches an outside image', async () => {
    for (const data of Object.values(IMAGES)) {
      const image = await thumbnail(storeImage(Buffer.from(data, 'base64')).url);
      expect(image?.readUInt32BE(0)).toBe(0x89504e47);
    }
    expect(await thumbnail('https://elsewhere.example/a.png')).toBeNull();
    expect(await thumbnail('media/../../etc/passwd')).toBeNull();
  });

  it('attaches the PDF to scheduled reports', async () => {
    save('report_schedules', { advertiser_id: ids.advertiser, recipients: 'a@example.com', frequency: 'weekly' });
    run('UPDATE report_schedules SET next_run_at = ?', new Date(NOW - 1000).toISOString());
    const sent: any[] = [];
    await runDueReports('https://ads.example', NOW, async (message) => void sent.push(message));
    expect(sent[0].attachments[0].filename).toMatch(/\.pdf$/);
    expect(Buffer.from(sent[0].attachments[0].content, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('falls back to the last 30 days for a malformed period', () => {
    expect(period('2026-01-01', '2026-01-31')).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(period('"><script>', undefined).from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

/** Answers like Cloudflare does, and keeps what it was asked. */
function cloudflare(days: number, asked: any[] = []) {
  return (async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    asked.push(body);
    if (asked.length > days) return Response.json({ data: null, errors: [{ message: 'cannot request data older than 8d' }] });
    const zone = {
      total: [{ count: 1000, sum: { visits: 400 } }],
      countries: [{ count: 700, dimensions: { name: 'AU' } }, { count: 300, dimensions: { name: 'NZ' } }],
      devices: [{ count: 1000, dimensions: { name: 'desktop' } }],
    };
    return Response.json({ data: { viewer: { zones: [zone] } }, errors: null });
  }) as typeof fetch;
}

describe('Cloudflare analytics', () => {
  it('asks for one local day of page views from people on the network’s host', async () => {
    const asked: any[] = [];
    await syncTraffic({ now: NOW, token: 't', request: cloudflare(99, asked) });
    expect(asked[0].variables).toEqual({ tag: 'zone123', host: 'site.example', start: '2026-03-09T13:00:00.000Z', end: '2026-03-10T13:00:00.000Z' });
    expect(asked[0].query).toContain('requestSource: "eyeball"');
    expect(asked).toHaveLength(30);
  });

  it('keeps what it got when backfilling past retention, without calling that a fault', async () => {
    const [result] = await syncTraffic({ now: NOW, token: 't', request: cloudflare(8) });
    expect(result).toEqual({ network: 'site', days: 8 });
    expect(trafficError(ids.network)).toBeUndefined();
    expect(trafficSummary(ids.network, RANGE.from, RANGE.to)).toMatchObject({ pageViews: 8000, visits: 3200, days: 8, countries: [['AU', 5600], ['NZ', 2400]] });
  });

  it('reports a rejected token and leaves ad figures alone', async () => {
    await syncTraffic({ now: NOW, token: 'bad', request: cloudflare(0) });
    expect(trafficError(ids.network)).toContain('older than 8d');
    expect(trafficSummary(ids.network, RANGE.from, RANGE.to)).toBeNull();
    expect(get("SELECT SUM(count) AS n FROM stats WHERE kind = 'view'")?.n).toBe(200);
  });

  it('prefers Web Analytics when a site tag is set', () => {
    expect(source({ cloudflare_zone_id: 'z' })).toBe('zone');
    expect(source({ cloudflare_zone_id: 'z', cloudflare_account_id: 'a', cloudflare_site_tag: 's' })).toBe('web-analytics');
    expect(source({})).toBeNull();
  });
});
