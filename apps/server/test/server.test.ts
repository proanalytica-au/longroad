import { beforeEach, describe, expect, it } from 'vitest';
import { seededRng } from '@longroad/core';
import { api } from '@/lib/api';
import { cloneCampaign, find, list, save } from '@/lib/crud';
import { openDatabase, useDatabase, run } from '@/lib/db';
import { previewToken, serve } from '@/lib/delivery';
import { handleMcp } from '@/lib/mcp';
import { inspectImage } from '@/lib/media';
import { staticPlacement } from '@/lib/newsletter';
import { csv, daily, dateRange, report, totals } from '@/lib/reports';
import { visitor } from '@/lib/request';
import { nextRun, runDueReports } from '@/lib/schedules';
import { sign, verify } from '@/lib/tokens';
import { read, record } from '@/lib/tracking';

const NOW = Date.parse('2026-03-10T02:00:00Z');
const RANGE = { from: '2026-03-01', to: '2026-03-31' };
const reader = visitor(new Headers({ 'user-agent': 'Mozilla/5.0 (Windows NT 10.0)', 'cf-ipcountry': 'AU' }));

let ids: { network: number; zone: number; advertiser: number; ad: number; campaign: number };

beforeEach(() => {
  process.env.LONGROAD_SECRET = 'test-secret';
  useDatabase(openDatabase(':memory:'));
  const network = save('networks', { name: 'Site', slug: 'site', timezone: 'Australia/Sydney' }).id;
  const zone = save('zones', { network_id: network, name: 'Top', key: 'top' }).id;
  const advertiser = save('advertisers', { network_id: network, name: 'Acme' }).id;
  const ad = save('advertisements', { advertiser_id: advertiser, name: 'Banner', click_url: 'https://acme.example/', image_url: 'https://acme.example/a.png' }).id;
  const campaign = save('campaigns', { advertiser_id: advertiser, name: 'Autumn' }).id;
  save('placements', { campaign_id: campaign, advertisement_id: ad, zone_id: zone });
  ids = { network, zone, advertiser, ad, campaign };
});

const request = (extra: object = {}) => ({ network: 'site', path: '/news', slots: [{ id: 's1', zone: 'top' }], ...extra });
const adsIn = (response: any) => response.slots.s1.ads;
const at = (now = NOW) => adsIn(serve(request(), reader, now))[0];

describe('delivery and tracking', () => {
  it('serves a placed ad with a tracked click link and no open redirect', () => {
    const ad = at();
    expect(ad).toMatchObject({ id: ids.ad, type: 'image', destination: 'https://acme.example/' });
    expect(ad.href).toBe(`c/${ad.token}`);
    expect(read(ad.token)).toMatchObject({ a: ids.ad, c: ids.campaign, co: 'AU', p: '/news' });
  });

  it('counts each event once per impression and rejects forged tokens', () => {
    const impression = read(at().token)!;
    expect(record(impression, 'view', NOW)).toBe(true);
    expect(record(impression, 'view', NOW)).toBe(false);
    expect(record(impression, 'click', NOW)).toBe(true);
    expect(record(impression, 'view', NOW + 2 * 86_400_000)).toBe(false);
    expect(read(`${at().token}x`)).toBeNull();
    expect(totals(RANGE)).toMatchObject({ views: 1, clicks: 1, ctr: 100, served: 2, requests: 2, fillRate: 100 });
  });

  it('records days in the network time zone and reports by dimension', () => {
    record(read(at().token)!, 'view', NOW);
    expect(report(RANGE, 'day')[0].key).toBe('2026-03-10');
    expect(report(RANGE, 'hour')[0].label).toBe('13:00');
    expect(report(RANGE, 'campaign')).toMatchObject([{ label: 'Autumn', views: 1 }]);
    expect(report(RANGE, 'zone')).toMatchObject([{ label: 'Top', views: 1, requests: 1 }]);
    expect(report(RANGE, 'page')).toMatchObject([{ label: '/news', views: 1 }]);
    expect(report({ ...RANGE, advertiser: 999 }, 'campaign')).toEqual([]);
  });

  it('ends default ranges on the network’s today, not UTC’s, and keeps quiet days', () => {
    // 20:00 UTC on the 10th is already the 11th in Sydney.
    const evening = Date.parse('2026-03-10T20:00:00Z');
    record(read(at(evening).token)!, 'view', evening);
    expect(dateRange(3, undefined, evening)).toEqual({ from: '2026-03-09', to: '2026-03-11' });
    expect(daily({ from: '2026-03-09', to: '2026-03-11' }).map((r) => r.views)).toEqual([0, 0, 1]);
  });

  it('stops at an impression cap using viewed, not served, ads', () => {
    save('campaigns', { impression_target: 1, target_type: 'cap' }, ids.campaign);
    const first = at();
    expect(at()).toBeDefined();
    record(read(first.token)!, 'view', NOW);
    expect(at()).toBeUndefined();
  });

  it('does not count bots or previews', () => {
    serve(request(), visitor(new Headers({ 'user-agent': 'Googlebot/2.1' })), NOW);
    const preview = adsIn(serve(request({ preview: previewToken(ids.ad, ids.zone, NOW) }), reader, NOW))[0];
    expect(record(read(preview.token)!, 'view', NOW)).toBe(false);
    expect(totals(RANGE)).toMatchObject({ requests: 0, served: 0, views: 0 });
  });

  it('keeps one network from seeing another', () => {
    expect(serve({ network: 'nope', slots: [] }, reader, NOW)).toBeNull();
    const other = save('networks', { name: 'Other', slug: 'other', timezone: 'UTC' }).id;
    const zone = save('zones', { network_id: other, name: 'Top', key: 'top' }).id;
    expect(() => save('placements', { campaign_id: ids.campaign, advertisement_id: ids.ad, zone_id: zone })).toThrow('different network');
  });
});

describe('records', () => {
  it('validates input and keeps untouched fields on update', () => {
    expect(() => save('zones', { network_id: ids.network, name: 'Bad', key: 'has space' })).toThrow('letters');
    expect(() => save('zones', { network_id: ids.network, name: 'Dup', key: 'top' })).toThrow('already in use');
    expect(() => save('advertisements', { advertiser_id: ids.advertiser, name: 'x', click_url: 'javascript:alert(1)' })).toThrow('http');
    expect(() => save('campaigns', { pacing: 'even' }, ids.campaign)).toThrow('Even pacing');
    expect(save('campaigns', { keywords: 'mro, air-freight' }, ids.campaign)).toMatchObject({ name: 'Autumn', keywords: ['mro', 'air-freight'] });
  });

  it('clones a campaign, paused, with its placements', () => {
    const copy = cloneCampaign(ids.campaign);
    expect(copy).toMatchObject({ name: 'Autumn (copy)', paused: true });
    expect(list('placements', { campaign_id: copy.id })).toHaveLength(1);
  });

  it('cascades deletes', () => {
    api.delete('advertisers', ids.advertiser);
    expect(find('campaigns', ids.campaign)).toBeUndefined();
    expect(list('placements')).toEqual([]);
  });
});

describe('newsletter placements', () => {
  it('keeps image and click in step, and wraps positions', () => {
    const second = save('advertisements', { advertiser_id: ids.advertiser, name: 'Two', click_url: 'https://acme.example/2' }).id;
    const campaign = save('campaigns', { advertiser_id: ids.advertiser, name: 'Spring' }).id;
    save('placements', { campaign_id: campaign, advertisement_id: second, zone_id: ids.zone });
    const first = staticPlacement(ids.zone, 0, 'issue-7', NOW)!;
    expect(staticPlacement(ids.zone, 0, 'issue-7', NOW + 5000)!.ad_id).toBe(first.ad_id);
    expect(staticPlacement(ids.zone, 1, 'issue-7', NOW)!.ad_id).not.toBe(first.ad_id);
    expect(staticPlacement(ids.zone, 2, 'issue-7', NOW)!.ad_id).toBe(first.ad_id);
  });
});

describe('integrations', () => {
  it('speaks MCP and keeps viewers read-only', () => {
    const call = (role: 'admin' | 'viewer', name: string, args: object) =>
      handleMcp({ id: 1, method: 'tools/call', params: { name, arguments: args } }, role) as any;
    expect(JSON.parse(call('viewer', 'list', { resource: 'zones' }).result.content[0].text)).toHaveLength(1);
    expect(call('viewer', 'delete', { resource: 'zones', id: ids.zone }).result.isError).toBe(true);
    expect(find('zones', ids.zone)).toBeDefined();
  });

  it('sends a due report once', async () => {
    const schedule = save('report_schedules', { advertiser_id: ids.advertiser, recipients: 'a@acme.example', next_run_at: new Date(NOW).toISOString() });
    const sent: any[] = [];
    const send = async (m: any) => void sent.push(m);
    await runDueReports('https://ads.example', NOW, send);
    await runDueReports('https://ads.example', NOW, send);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain('https://ads.example/r/');
    expect(find('report_schedules', schedule.id)!.next_run_at).toBe(nextRun('weekly', NOW, 'Australia/Sydney'));
  });

  it('dates the next weekly run to Monday 7am local', () => {
    expect(nextRun('weekly', NOW, 'Australia/Sydney')).toBe('2026-03-15T20:00:00.000Z');
  });

  it('neutralises spreadsheet formulas in CSV', () => {
    expect(csv([{ label: '=HYPERLINK("x")', views: 1 } as any], [['label', 'Name'], ['views', 'Views']])).toBe('Name,Views\n"\'=HYPERLINK(""x"")",1');
  });

  it('separates token purposes and checks image bytes', () => {
    expect(verify(sign({ a: 1 }, 'preview'), 'impression')).toBeNull();
    expect(inspectImage(Buffer.from('<svg onload="alert(1)"></svg>   '))).toBeNull();
    run('SELECT 1');
  });
});
