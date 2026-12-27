export type Device = 'mobile' | 'desktop';
export type Priority = 'sponsorship' | 'standard' | 'remnant';
/** none: once per page. campaign: again with a different ad. ad: anything repeats. force: take every slot (roadblock). */
export type RepeatMode = 'none' | 'campaign' | 'ad' | 'force';

export interface GeoRule {
  mode: 'include' | 'exclude';
  country?: string;
  region?: string;
  city?: string;
  lat?: number;
  lon?: number;
  radiusKm?: number;
}

export interface Geo {
  country?: string;
  region?: string;
  city?: string;
  lat?: number;
  lon?: number;
}

export interface Campaign {
  id: number;
  /** Epoch ms. */
  startAt?: number | null;
  endAt?: number | null;
  createdAt?: number;
  paused: boolean;
  impressionTarget?: number | null;
  /** goal is informational, cap stops delivery. */
  targetType: 'goal' | 'cap';
  pacing: 'asap' | 'even';
  clickCap?: number | null;
  priority: Priority;
  /** Relative share of voice against other standard or remnant campaigns. */
  weight: number;
  repeat: RepeatMode;
  keywords: string[];
  keywordExclusive: boolean;
  negativeKeywords: string[];
  /** 0 = Sunday. Empty means every day. */
  days: number[];
  /** Local hours, [from, to). May wrap past midnight. */
  hourFrom?: number | null;
  hourTo?: number | null;
  geo: GeoRule[];
  targets: Record<string, string[]>;
  /** Views per visitor per day. */
  frequencyCap?: number | null;
}

export interface Candidate {
  campaign: Campaign;
  adId: number;
  zoneId: number;
  device: 'all' | Device;
  /** Share of this ad against other ads of the same campaign. */
  weight: number;
}

export interface Delivered {
  views: number;
  clicks: number;
}

export interface RequestContext {
  now: number;
  timezone: string;
  device: Device;
  geo: Geo;
  keywords: string[];
  targets: Record<string, string>;
  /** campaign id -> views by this visitor today */
  frequency: Record<number, number>;
}

export interface Slot {
  id: string;
  zoneId: number;
  /** How many ads to return for this slot. */
  count: number;
  allowDuplicates: boolean;
}

export interface PageExclusions {
  campaigns: number[];
  ads: number[];
}
