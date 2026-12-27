import { describe, expect, it } from 'vitest';
import {
  decide,
  ineligibility,
  localTime,
  seededRng,
  zonedToUtc,
  type Campaign,
  type Candidate,
  type RequestContext,
  type Slot,
} from '../src/index.js';

const NOW = Date.parse('2026-03-10T02:00:00Z');

const campaign = (id: number, over: Partial<Campaign> = {}): Campaign => ({
  id,
  paused: false,
  targetType: 'goal',
  pacing: 'asap',
  priority: 'standard',
  weight: 1,
  repeat: 'none',
  keywords: [],
  keywordExclusive: false,
  negativeKeywords: [],
  days: [],
  geo: [],
  targets: {},
  ...over,
});
const ad = (c: Campaign, adId = c.id, zoneId = 1): Candidate => ({ campaign: c, adId, zoneId, device: 'all', weight: 1 });
const context = (over: Partial<RequestContext> = {}): RequestContext => ({
  now: NOW,
  timezone: 'Australia/Sydney',
  device: 'desktop',
  geo: {},
  keywords: [],
  targets: {},
  frequency: {},
  ...over,
});
const slot = (id: string, zoneId = 1, count = 1): Slot => ({ id, zoneId, count, allowDuplicates: false });

function shares(candidates: Candidate[], runs = 20_000) {
  const rng = seededRng('shares');
  const wins: Record<number, number> = {};
  for (let i = 0; i < runs; i++) {
    const [pick] = decide({ slots: [slot('a')], candidates, context: context(), delivered: new Map(), rng }).get('a')!;
    if (pick) wins[pick.adId] = (wins[pick.adId] ?? 0) + 1 / runs;
  }
  return wins;
}

describe('rotation', () => {
  it('splits share of voice by campaign weight', () => {
    const got = shares([ad(campaign(1, { weight: 1.5 })), ad(campaign(2, { weight: 0.5 }))]);
    expect(got[1]).toBeCloseTo(0.75, 1);
    expect(got[2]).toBeCloseTo(0.25, 1);
  });

  it('does not give a campaign more share for having more creatives', () => {
    const many = campaign(1);
    const got = shares([ad(many, 11), ad(many, 12), ad(many, 13), ad(campaign(2), 20)]);
    expect(got[20]).toBeCloseTo(0.5, 1);
  });

  it('lets sponsorships split evenly and shuts out everything below', () => {
    const got = shares([
      ad(campaign(1, { priority: 'sponsorship', weight: 9 })),
      ad(campaign(2, { priority: 'sponsorship' })),
      ad(campaign(3)),
    ]);
    expect(got[1]).toBeCloseTo(0.5, 1);
    expect(got[3]).toBeUndefined();
  });

  it('serves remnant only when nothing else can', () => {
    expect(shares([ad(campaign(1, { priority: 'remnant' })), ad(campaign(2))])[1]).toBeUndefined();
    expect(shares([ad(campaign(1, { priority: 'remnant' })), ad(campaign(2, { paused: true }))])[1]).toBeCloseTo(1);
  });
});

describe('a page', () => {
  const page = (candidates: Candidate[], slots: Slot[], exclude?: { campaigns: number[]; ads: number[] }) =>
    decide({ slots, candidates, context: context(), delivered: new Map(), exclude, rng: seededRng('page') });

  it('does not repeat a campaign across slots by default', () => {
    const c = campaign(1);
    const got = page([ad(c, 1, 1), ad(c, 2, 2)], [slot('a', 1), slot('b', 2)]);
    expect(got.get('a')).toHaveLength(1);
    expect(got.get('b')).toHaveLength(0);
  });

  it('honours campaigns already on the page', () => {
    const got = page([ad(campaign(1)), ad(campaign(2))], [slot('a')], { campaigns: [1], ads: [] });
    expect(got.get('a')![0].adId).toBe(2);
  });

  it('allows a different ad of the same campaign when the campaign may repeat', () => {
    const c = campaign(1, { repeat: 'campaign' });
    const got = page([ad(c, 1), ad(c, 2)], [slot('a'), slot('b')]);
    expect(new Set([got.get('a')![0].adId, got.get('b')![0].adId]).size).toBe(2);
  });

  it('returns distinct ads for a multi-ad zone', () => {
    const got = page([ad(campaign(1)), ad(campaign(2)), ad(campaign(3))], [slot('a', 1, 3)]);
    expect(new Set(got.get('a')!.map((c) => c.adId)).size).toBe(3);
  });

  it('gives a winning roadblock every slot it is placed in', () => {
    const takeover = campaign(1, { repeat: 'force', priority: 'sponsorship' });
    const got = page(
      [ad(takeover, 1, 1), ad(takeover, 2, 2), ad(campaign(2, { priority: 'sponsorship' }), 3, 2)],
      [slot('a', 1), slot('b', 2)],
    );
    expect(got.get('b')![0].campaign.id).toBe(1);
  });

  it('keeps a roadblock together when the page is filled over two requests', () => {
    const takeover = campaign(1, { repeat: 'force', priority: 'sponsorship' });
    const rival = campaign(2, { priority: 'sponsorship' });
    // The first request (say, a skin in the layout) already put the roadblock on the page.
    for (let i = 0; i < 20; i++) {
      const got = decide({
        slots: [slot('b', 2)],
        candidates: [ad(takeover, 1, 2), ad(rival, 3, 2)],
        context: context(),
        delivered: new Map(),
        exclude: { campaigns: [1], ads: [9] },
        rng: seededRng(`later-${i}`),
      });
      expect(got.get('b')![0].campaign.id).toBe(1);
    }
  });
});

describe('eligibility', () => {
  const why = (over: Partial<Campaign>, ctx: Partial<RequestContext> = {}, views = 0) =>
    ineligibility(campaign(1, over), context(ctx), { views, clicks: 0 });

  it('applies flight dates and caps', () => {
    expect(why({ startAt: NOW + 1 })).toBe('not-started');
    expect(why({ endAt: NOW })).toBe('ended');
    expect(why({ impressionTarget: 10, targetType: 'cap' }, {}, 10)).toBe('impression-cap');
    expect(why({ impressionTarget: 10, targetType: 'goal' }, {}, 10)).toBeNull();
  });

  it('holds back an evenly paced campaign that is ahead of schedule', () => {
    const half = { pacing: 'even' as const, impressionTarget: 1000, startAt: NOW - 1000, endAt: NOW + 1000 };
    expect(why(half, {}, 400)).toBeNull();
    expect(why(half, {}, 600)).toBe('pacing');
  });

  it('reads day and hour targeting in the network time zone', () => {
    // 02:00 UTC on Tuesday is 13:00 Tuesday in Sydney.
    expect(why({ days: [2] })).toBeNull();
    expect(why({ days: [1] })).toBe('day');
    expect(why({ hourFrom: 9, hourTo: 17 })).toBeNull();
    expect(why({ hourFrom: 22, hourTo: 6 })).toBe('hour');
  });

  it('applies keyword, geo, target and frequency rules', () => {
    expect(why({ keywords: ['mro'], keywordExclusive: true })).toBe('keyword');
    expect(why({ keywords: ['mro'] })).toBeNull();
    expect(why({ negativeKeywords: ['crash'] }, { keywords: ['crash'] })).toBe('negative-keyword');
    expect(why({ geo: [{ mode: 'include', country: 'AU' }] })).toBe('geo');
    expect(why({ geo: [{ mode: 'include', country: 'au' }] }, { geo: { country: 'AU' } })).toBeNull();
    const sydney = { mode: 'include' as const, lat: -33.87, lon: 151.21, radiusKm: 50 };
    expect(why({ geo: [sydney] }, { geo: { lat: -33.9, lon: 151.1 } })).toBeNull();
    expect(why({ geo: [sydney] }, { geo: { lat: -37.81, lon: 144.96 } })).toBe('geo');
    expect(why({ targets: { section: ['news'] } })).toBe('target');
    expect(why({ frequencyCap: 2 }, { frequency: { 1: 2 } })).toBe('frequency');
  });
});

describe('time', () => {
  it('round-trips wall-clock time across daylight saving', () => {
    expect(zonedToUtc('2026-01-15T00:00', 'Australia/Sydney')).toBe(Date.parse('2026-01-14T13:00:00Z'));
    expect(zonedToUtc('2026-07-15T00:00', 'Australia/Sydney')).toBe(Date.parse('2026-07-14T14:00:00Z'));
    expect(localTime(Date.parse('2026-07-14T14:00:00Z'), 'Australia/Sydney')).toMatchObject({ date: '2026-07-15', hour: 0 });
  });
});
