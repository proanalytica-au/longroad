import { effectiveWeight, ineligibility } from './eligibility.js';
import { weightedPick, type Rng } from './random.js';
import type { Candidate, Delivered, PageExclusions, Priority, RequestContext, Slot } from './types.js';

const PRIORITIES: Priority[] = ['sponsorship', 'standard', 'remnant'];
const NOTHING: Delivered = { views: 0, clicks: 0 };

export interface DecideInput {
  slots: Slot[];
  candidates: Candidate[];
  context: RequestContext;
  delivered: Map<number, Delivered>;
  /** Already on the page from earlier requests. */
  exclude?: PageExclusions;
  rng?: Rng;
}

/**
 * Fill every slot on a page in one pass, so de-duplication and roadblocks are coordinated
 * instead of racing between separate per-zone requests.
 */
export function decide(input: DecideInput): Map<string, Candidate[]> {
  const { slots, context, delivered, rng = Math.random } = input;
  const usedCampaigns = new Set(input.exclude?.campaigns);
  const usedAds = new Set(input.exclude?.ads);

  const eligible = input.candidates.filter(
    (c) =>
      (c.device === 'all' || c.device === context.device) &&
      ineligibility(c.campaign, context, delivered.get(c.campaign.id) ?? NOTHING) === null,
  );
  const byZone = new Map<number, Candidate[]>();
  for (const c of eligible) byZone.set(c.zoneId, [...(byZone.get(c.zoneId) ?? []), c]);

  /** Campaign first, then an ad within it, so extra creatives never buy extra share of voice. */
  const draw = (pool: Candidate[]): Candidate | undefined => {
    const tier = PRIORITIES.find((p) => pool.some((c) => c.campaign.priority === p));
    if (!tier) return undefined;
    const campaigns = new Map<number, Candidate[]>();
    for (const c of pool) {
      if (c.campaign.priority !== tier) continue;
      campaigns.set(c.campaign.id, [...(campaigns.get(c.campaign.id) ?? []), c]);
    }
    const ads = weightedPick(
      [...campaigns.values()],
      (group) =>
        tier === 'sponsorship'
          ? 1
          : effectiveWeight(group[0].campaign, context, delivered.get(group[0].campaign.id) ?? NOTHING),
      rng,
    )!;
    return weightedPick(ads, (c) => c.weight, rng);
  };

  // A roadblock campaign has to win the first slot it can appear in; if it does, it takes the rest.
  // One already on the page won in an earlier request, so it keeps the rest of the page.
  let roadblock = eligible.find((c) => c.campaign.repeat === 'force' && usedCampaigns.has(c.campaign.id))?.campaign.id;
  for (const slot of roadblock === undefined ? slots : []) {
    const pool = byZone.get(slot.zoneId) ?? [];
    if (!pool.some((c) => c.campaign.repeat === 'force')) continue;
    const winner = draw(pool);
    if (winner?.campaign.repeat === 'force') roadblock = winner.campaign.id;
    break;
  }

  const result = new Map<string, Candidate[]>();
  for (const slot of slots) {
    const pool = byZone.get(slot.zoneId) ?? [];
    const picks: Candidate[] = [];
    while (picks.length < slot.count) {
      const available = pool.filter((c) => {
        if (picks.some((p) => p.adId === c.adId)) return false;
        if (slot.allowDuplicates) return true;
        if (c.campaign.repeat === 'none') return !usedCampaigns.has(c.campaign.id) && !usedAds.has(c.adId);
        if (c.campaign.repeat === 'campaign') return !usedAds.has(c.adId);
        return true;
      });
      const takeover = available.filter((c) => c.campaign.id === roadblock);
      const pick = draw(takeover.length ? takeover : available);
      if (!pick) break;
      picks.push(pick);
      usedCampaigns.add(pick.campaign.id);
      usedAds.add(pick.adId);
    }
    result.set(slot.id, picks);
  }
  return result;
}
