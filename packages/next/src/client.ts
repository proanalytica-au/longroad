/** Framework-agnostic transport: batches zone requests, remembers what is on the page, sends events. */

export interface Ad {
  id: number;
  campaign: number;
  /** True when the campaign limits views per visitor. */
  capped: boolean;
  name: string;
  token: string;
  type: 'image' | 'native' | 'video' | 'carousel' | 'html';
  /** Tracked click link, relative to basePath. */
  href: string | null;
  /** The advertiser's URL, for pages that handle the click themselves. */
  destination: string | null;
  image?: string;
  mobileImage?: string;
  alt?: string;
  headline?: string;
  body?: string;
  cta?: string;
  video?: string;
  slides?: string[];
  frame?: string;
  width?: number;
  height?: number;
}

export interface ZoneInfo {
  key: string;
  display: 'standard' | 'rotation';
  rotationMs: number | null;
  animation: 'none' | 'fade' | 'slide' | null;
  width: number | null;
  height: number | null;
  label: string | null;
}

export type SlotState =
  | { status: 'loading' }
  | { status: 'ready'; zone: ZoneInfo; ads: Ad[] }
  | { status: 'empty'; zone?: ZoneInfo }
  | { status: 'error' };

export interface SlotOptions {
  zone: string;
  count?: number;
}

export interface ClientOptions {
  network: string;
  basePath?: string;
  targets?: Record<string, string>;
  keywords?: string[];
  /** Use the URL path segments as keywords, such as a category or article slug. */
  keywordsFromPath?: boolean;
  fetch?: typeof fetch;
}

export type EventKind = 'view' | 'viewable' | 'hover' | 'click' | 'event';

interface Entry {
  options: SlotOptions;
  listener: (state: SlotState) => void;
  state: SlotState;
  dirty: boolean;
}

export class AdClient {
  options: ClientOptions;
  private slots = new Map<string, Entry>();
  private keywordSets = new Map<string, string[]>();
  private sent = new Set<string>();
  private path: string | null = null;
  private generation = 0;
  private busy = false;
  private scheduled = false;

  constructor(options: ClientOptions) {
    this.options = options;
  }

  get basePath() {
    return (this.options.basePath ?? '/api/lr').replace(/\/$/, '');
  }

  url(value: string): string {
    return /^(https?:|data:|mailto:|\/)/i.test(value) ? value : `${this.basePath}/${value}`;
  }

  register(id: string, options: SlotOptions, listener: (state: SlotState) => void): () => void {
    this.slots.set(id, { options, listener, state: { status: 'loading' }, dirty: true });
    this.schedule();
    return () => void this.slots.delete(id);
  }

  /** A new page: every zone on it gets a fresh decision. */
  setPath(path: string) {
    if (path === this.path) return;
    this.path = path;
    this.refresh();
  }

  setKeywords(owner: string, keywords: string[] | null) {
    if (keywords) this.keywordSets.set(owner, keywords);
    else this.keywordSets.delete(owner);
  }

  refresh(id?: string) {
    if (!id) {
      this.generation++;
      this.busy = false;
    }
    for (const [key, entry] of this.slots) {
      if (!id || key === id) entry.dirty = true;
    }
    this.schedule();
  }

  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    // Zones that mount together share one request.
    setTimeout(() => {
      this.scheduled = false;
      void this.flush();
    }, 0);
  }

  private keywords(): string[] {
    const fromPath = this.options.keywordsFromPath === false ? [] : (this.path ?? '').split('/').filter(Boolean);
    return [...new Set([...fromPath, ...(this.options.keywords ?? []), ...[...this.keywordSets.values()].flat()])];
  }

  private async flush() {
    // One request at a time, so a later batch knows what the earlier one put on the page.
    if (this.busy || this.path === null) return;
    const batch = [...this.slots].filter(([, e]) => e.dirty).slice(0, 40);
    if (!batch.length) return;
    this.busy = true;
    const generation = this.generation;
    const shown = [...this.slots.values()].flatMap((e) => (!e.dirty && e.state.status === 'ready' ? e.state.ads : []));
    for (const [, entry] of batch) entry.dirty = false;

    let results: Record<string, { zone: ZoneInfo; ads: Ad[] }> | null = null;
    try {
      const request = this.options.fetch ?? fetch;
      const response = await request(`${this.basePath}/decide`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          network: this.options.network,
          path: this.path,
          keywords: this.keywords(),
          targets: this.options.targets,
          slots: batch.map(([id, e]) => ({ id, zone: e.options.zone, count: e.options.count })),
          exclude: { campaigns: shown.map((a) => a.campaign).filter(Boolean), ads: shown.map((a) => a.id) },
          frequency: this.frequency(),
          preview: typeof location === 'undefined' ? undefined : (new URLSearchParams(location.search).get('longroad_preview') ?? undefined),
        }),
      });
      if (response.ok) results = (await response.json()).slots;
    } catch {
      // Ads failing must never break the page; zones fall back.
    }
    if (generation !== this.generation) return;
    this.busy = false;
    for (const [id, entry] of batch) {
      if (this.slots.get(id) !== entry) continue;
      const result = results?.[id];
      entry.state = !results
        ? { status: 'error' }
        : result?.ads.length
          ? { status: 'ready', zone: result.zone, ads: result.ads }
          : { status: 'empty', zone: result?.zone };
      entry.listener(entry.state);
    }
    if ([...this.slots.values()].some((e) => e.dirty)) this.schedule();
  }

  track(kind: EventKind, ad: Ad, name?: string) {
    if (kind !== 'event') {
      const key = `${kind}:${ad.token}`;
      if (this.sent.has(key)) return;
      this.sent.add(key);
    }
    if (kind === 'view' && ad.capped) this.countFrequency(ad.campaign);
    const url = `${this.basePath}/t`;
    const body = JSON.stringify({ k: kind, t: ad.token, name });
    if (this.options.fetch) void this.options.fetch(url, { method: 'POST', body }).catch(() => {});
    else if (!navigator.sendBeacon?.(url, body)) void fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
  }

  // Frequency caps are kept in the visitor's browser: no cookie, no server-side profile.
  private get frequencyKey() {
    return `longroad:frequency:${this.options.network}`;
  }

  private frequency(): Record<string, number> {
    try {
      const stored = JSON.parse(localStorage.getItem(this.frequencyKey) ?? '{}');
      return stored.day === new Date().toDateString() ? stored.counts : {};
    } catch {
      return {};
    }
  }

  private countFrequency(campaign: number) {
    const counts = this.frequency();
    counts[campaign] = (counts[campaign] ?? 0) + 1;
    try {
      localStorage.setItem(this.frequencyKey, JSON.stringify({ day: new Date().toDateString(), counts }));
    } catch {
      // Private browsing: the cap simply does not apply.
    }
  }
}
