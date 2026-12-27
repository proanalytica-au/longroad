import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdClient, type SlotState } from '../src/client.js';
import { createLongroadProxy } from '../src/proxy.js';

const ad = (id: number) => ({ id, campaign: id * 10, capped: false, token: `t${id}`, name: 'a', type: 'image' as const, href: `c/t${id}`, destination: null });

function setup(respond: (body: any) => Record<string, unknown>) {
  const calls: any[] = [];
  const fetcher = vi.fn(async (_url: any, init: any) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    return new Response(JSON.stringify({ slots: respond(body) }));
  });
  return { calls, client: new AdClient({ network: 'site', fetch: fetcher as typeof fetch }) };
}
const settle = () => new Promise((r) => setTimeout(r, 10));
const fill = (body: any) => Object.fromEntries(body.slots.map((s: any, i: number) => [s.id, { zone: { key: s.zone }, ads: [ad(body.slots.length * 100 + i)] }]));

afterEach(() => vi.unstubAllGlobals());

describe('AdClient', () => {
  it('batches zones mounted together into one request', async () => {
    const { calls, client } = setup(fill);
    const states: SlotState[] = [];
    client.register('a', { zone: 'top' }, (s) => states.push(s));
    client.register('b', { zone: 'side' }, (s) => states.push(s));
    client.setPath('/news/defence');
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ network: 'site', path: '/news/defence', keywords: ['news', 'defence'] });
    expect(states.map((s) => s.status)).toEqual(['ready', 'ready']);
  });

  it('tells a later batch what is already on screen, and starts afresh on a new page', async () => {
    const { calls, client } = setup(fill);
    client.setPath('/');
    client.register('a', { zone: 'top' }, () => {});
    await settle();
    client.register('b', { zone: 'lazy' }, () => {});
    await settle();
    expect(calls[1].slots).toEqual([{ id: 'b', zone: 'lazy' }]);
    expect(calls[1].exclude.ads).toEqual([100]);
    client.setPath('/next');
    await settle();
    expect(calls[2].slots).toHaveLength(2);
    expect(calls[2].exclude.ads).toEqual([]);
  });

  it('reports each impression once and survives a dead server', async () => {
    const sent: string[] = [];
    const client = new AdClient({ network: 'site', fetch: (async (url: string, init: any) => {
      if (url.endsWith('/t')) sent.push(init.body);
      throw new Error('down');
    }) as typeof fetch });
    let state: SlotState | undefined;
    client.setPath('/');
    client.register('a', { zone: 'top' }, (s) => (state = s));
    await settle();
    expect(state).toEqual({ status: 'error' });
    client.track('view', ad(1));
    client.track('view', ad(1));
    expect(sent).toHaveLength(1);
  });
});

describe('proxy', () => {
  const call = (path: string[], headers: Record<string, string> = {}) =>
    createLongroadProxy({ server: 'http://ads:4400', secret: 's' }).GET(new Request(`http://site/api/lr/${path.join('/')}?seed=1`, { headers }), {
      params: Promise.resolve({ path }),
    });

  it('forwards only ad endpoints, with the visitor’s location', async () => {
    const upstream = vi.fn(async (_url: string, _init: any) => new Response(null, { status: 302, headers: { location: 'https://a.example/' } }));
    vi.stubGlobal('fetch', upstream);
    for (const path of [['v1', 'zones'], ['c', '..', '..', 'login']]) expect((await call(path)).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();

    const response = await call(['c', 'tok'], { 'cf-ipcountry': 'AU', 'cf-connecting-ip': '203.0.113.9', 'x-longroad-country': 'ZZ' });
    expect(response.headers.get('location')).toBe('https://a.example/');
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe('http://ads:4400/api/ad/c/tok?seed=1');
    expect(init.headers.get('x-longroad-country')).toBe('AU');
    expect(init.headers.get('x-longroad-ip')).toBe('203.0.113.9');
  });
});
