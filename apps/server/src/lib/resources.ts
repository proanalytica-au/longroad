/**
 * One description of every editable record. The database schema, validation, REST API,
 * MCP tools and dashboard forms are all derived from this file.
 */
export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'boolean'
  | 'select'
  | 'datetime'
  | 'list'
  | 'days'
  | 'ref'
  | 'json'
  | 'url'
  | 'image';

export interface Field {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: [value: string, label: string][];
  ref?: ResourceName;
  default?: unknown;
  help?: string;
  min?: number;
  max?: number;
  /** Dashboard only: show this field when another one has one of these values. */
  showIf?: [field: string, values: string[]];
}

export interface Resource {
  title: string;
  singular: string;
  fields: Field[];
  /** Columns in the dashboard list. */
  list: string[];
}

export type ResourceName =
  | 'networks'
  | 'zones'
  | 'advertisers'
  | 'advertisements'
  | 'campaigns'
  | 'placements'
  | 'report_schedules';

export const AD_TYPES: [string, string][] = [
  ['image', 'Image'],
  ['native', 'Native (headline and text)'],
  ['video', 'Video'],
  ['carousel', 'Carousel'],
  ['html', 'HTML5 / third-party tag'],
];

const name: Field = { name: 'name', label: 'Name', type: 'text', required: true };
const archived: Field = { name: 'archived', label: 'Archived', type: 'boolean', default: false };

export const RESOURCES: Record<ResourceName, Resource> = {
  networks: {
    title: 'Networks',
    singular: 'network',
    list: ['name', 'slug', 'timezone'],
    fields: [
      name,
      { name: 'slug', label: 'Key', type: 'text', required: true, help: 'Used by your site: <AdProvider network="key">' },
      { name: 'timezone', label: 'Time zone', type: 'text', required: true, default: 'UTC', help: 'IANA name, such as Australia/Sydney. Flights, day targeting and reports use it.' },
      { name: 'site_url', label: 'Website', type: 'url', help: 'Used to build live preview links.' },
      { name: 'public_url', label: 'Ad server address', type: 'url', help: 'Such as https://ads.example.com. Used in report, preview and newsletter links.' },
      { name: 'cloudflare_zone_id', label: 'Cloudflare zone ID', type: 'text', help: 'Reads site traffic for this website. Needs CLOUDFLARE_API_TOKEN on the server.' },
      { name: 'cloudflare_account_id', label: 'Cloudflare account ID', type: 'text', help: 'With a Web Analytics site tag, real-browser page views are used instead of zone traffic.' },
      { name: 'cloudflare_site_tag', label: 'Web Analytics site tag', type: 'text' },
      { name: 'share_traffic', label: 'Show site traffic in advertiser reports', type: 'boolean', default: false },
    ],
  },
  zones: {
    title: 'Zones',
    singular: 'zone',
    list: ['name', 'key', 'network_id', 'display', 'ad_count'],
    fields: [
      name,
      { name: 'network_id', label: 'Network', type: 'ref', ref: 'networks', required: true },
      { name: 'key', label: 'Key', type: 'text', required: true, help: 'Used by your site: <AdZone zone="key">' },
      { name: 'display', label: 'Display type', type: 'select', default: 'standard', options: [['standard', 'Standard: new ad each page view'], ['rotation', 'Rotation: ads change on a timer']] },
      { name: 'ad_count', label: 'Advertisement count', type: 'number', default: 1, min: 1, max: 20, help: 'Standard: ads shown at once. Rotation: ads that cycle.' },
      { name: 'rotation_ms', label: 'Rotation interval (ms)', type: 'number', default: 8000, min: 1000, showIf: ['display', ['rotation']] },
      { name: 'animation', label: 'Animation', type: 'select', default: 'fade', options: [['none', 'None'], ['fade', 'Fade'], ['slide', 'Slide']], showIf: ['display', ['rotation']] },
      { name: 'width', label: 'Width (px)', type: 'number', min: 1, help: 'With height, reserves the space before the ad loads.' },
      { name: 'height', label: 'Height (px)', type: 'number', min: 1 },
      { name: 'allow_duplicates', label: 'Allow duplicate ads on a page', type: 'boolean', default: false },
      { name: 'label', label: 'Advertisement label', type: 'text', help: 'Shown above the zone. Leave blank for none.' },
      { name: 'max_campaigns', label: 'Concurrent campaigns', type: 'number', min: 1, help: 'For availability tracking only.' },
      archived,
    ],
  },
  advertisers: {
    title: 'Advertisers',
    singular: 'advertiser',
    list: ['name', 'network_id', 'contact_email'],
    fields: [
      name,
      { name: 'network_id', label: 'Network', type: 'ref', ref: 'networks', required: true },
      { name: 'contact_email', label: 'Contact email', type: 'text' },
      { name: 'logo_url', label: 'Logo', type: 'image' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
      archived,
    ],
  },
  advertisements: {
    title: 'Advertisements',
    singular: 'advertisement',
    list: ['name', 'advertiser_id', 'type'],
    fields: [
      name,
      { name: 'advertiser_id', label: 'Advertiser', type: 'ref', ref: 'advertisers', required: true },
      { name: 'type', label: 'Format', type: 'select', default: 'image', options: AD_TYPES },
      { name: 'click_url', label: 'Click-through URL', type: 'url' },
      { name: 'image_url', label: 'Image', type: 'image', showIf: ['type', ['image', 'native', 'video']], help: 'For video ads this is the poster frame.' },
      { name: 'mobile_image_url', label: 'Mobile image', type: 'image', showIf: ['type', ['image']], help: 'Shown below 640px wide.' },
      { name: 'alt', label: 'Alt text', type: 'text', showIf: ['type', ['image']] },
      { name: 'headline', label: 'Headline', type: 'text', showIf: ['type', ['native']] },
      { name: 'body', label: 'Body', type: 'textarea', showIf: ['type', ['native']] },
      { name: 'cta', label: 'Call to action', type: 'text', showIf: ['type', ['native']] },
      { name: 'video_url', label: 'Video URL (mp4 or webm)', type: 'url', showIf: ['type', ['video']] },
      { name: 'slides', label: 'Slide image URLs', type: 'list', showIf: ['type', ['carousel']], help: 'Comma separated.' },
      { name: 'html', label: 'HTML', type: 'textarea', showIf: ['type', ['html']], help: 'Runs in a sandboxed frame. Use %%CLICK_URL%% for tracked links.' },
      { name: 'width', label: 'Width (px)', type: 'number', min: 1 },
      { name: 'height', label: 'Height (px)', type: 'number', min: 1 },
      archived,
    ],
  },
  campaigns: {
    title: 'Campaigns',
    singular: 'campaign',
    list: ['name', 'advertiser_id', 'start_at', 'end_at', 'priority'],
    fields: [
      name,
      { name: 'advertiser_id', label: 'Advertiser', type: 'ref', ref: 'advertisers', required: true },
      { name: 'start_at', label: 'Start', type: 'datetime' },
      { name: 'end_at', label: 'End', type: 'datetime' },
      { name: 'paused', label: 'Paused', type: 'boolean', default: false },
      { name: 'priority', label: 'Priority', type: 'select', default: 'standard', options: [['sponsorship', 'Sponsorship: always first'], ['standard', 'Standard'], ['remnant', 'Remnant: only when nothing else can serve']] },
      { name: 'weight', label: 'Weight', type: 'number', default: 1, min: 0.01, max: 10, help: 'Share of voice. 0.5 low, 1 default, 1.5 high.' },
      { name: 'impression_target', label: 'Impression target', type: 'number', min: 1 },
      { name: 'target_type', label: 'Target is a', type: 'select', default: 'goal', options: [['goal', 'Goal (keeps serving)'], ['cap', 'Cap (stops serving)']] },
      { name: 'pacing', label: 'Pacing', type: 'select', default: 'asap', options: [['asap', 'As soon as possible'], ['even', 'Even over the flight']] },
      { name: 'click_cap', label: 'Click cap', type: 'number', min: 1 },
      { name: 'frequency_cap', label: 'Views per visitor per day', type: 'number', min: 1 },
      { name: 'repeat', label: 'Repeat on a page', type: 'select', default: 'none', options: [['none', 'No repeating'], ['campaign', 'Allow repeating (campaign)'], ['ad', 'Allow repeating (advertisement)'], ['force', 'Force repeating (roadblock)']] },
      { name: 'keywords', label: 'Keywords', type: 'list', help: 'Lowercase, hyphenated phrases, comma separated.' },
      { name: 'keyword_exclusive', label: 'Keyword exclusivity', type: 'boolean', default: false },
      { name: 'negative_keywords', label: 'Negative keywords', type: 'list' },
      { name: 'days', label: 'Days', type: 'days', help: 'None ticked means every day.' },
      { name: 'hour_from', label: 'From hour', type: 'number', min: 0, max: 23 },
      { name: 'hour_to', label: 'To hour', type: 'number', min: 1, max: 24 },
      { name: 'geo', label: 'Geotargeting', type: 'json', help: '[{"mode":"include","country":"AU"}] or with lat, lon and radiusKm.' },
      { name: 'targets', label: 'Custom targets', type: 'json', help: '{"section":["news","defence"]}' },
      archived,
    ],
  },
  placements: {
    title: 'Placements',
    singular: 'placement',
    list: ['campaign_id', 'advertisement_id', 'zone_id', 'device'],
    fields: [
      { name: 'campaign_id', label: 'Campaign', type: 'ref', ref: 'campaigns', required: true },
      { name: 'advertisement_id', label: 'Advertisement', type: 'ref', ref: 'advertisements', required: true },
      { name: 'zone_id', label: 'Zone', type: 'ref', ref: 'zones', required: true },
      { name: 'device', label: 'Device', type: 'select', default: 'all', options: [['all', 'All'], ['desktop', 'Desktop'], ['mobile', 'Mobile and tablet']] },
      { name: 'weight', label: 'Ad weight within campaign', type: 'number', default: 1, min: 0.01, max: 100 },
    ],
  },
  report_schedules: {
    title: 'Report schedules',
    singular: 'report schedule',
    list: ['advertiser_id', 'recipients', 'frequency', 'next_run_at'],
    fields: [
      { name: 'advertiser_id', label: 'Advertiser', type: 'ref', ref: 'advertisers', required: true },
      { name: 'recipients', label: 'Recipients', type: 'list', required: true, help: 'Email addresses, comma separated.' },
      { name: 'frequency', label: 'Frequency', type: 'select', default: 'weekly', options: [['weekly', 'Every Monday'], ['monthly', 'First of the month']] },
      { name: 'next_run_at', label: 'Next run', type: 'datetime' },
    ],
  },
};

export const isResource = (value: string): value is ResourceName => Object.hasOwn(RESOURCES, value);

export class ValidationError extends Error {
  constructor(
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

const KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

function webUrl(value: string, field: Field): string {
  // Uploaded files are stored as a relative "media/..." path.
  if (field.type === 'image' && /^media\/[a-f0-9]+\.(png|jpg|gif|webp)$/.test(value)) return value;
  if (/^https?:\/\/[^\s]+$/i.test(value) || /^mailto:[^\s]+$/i.test(value)) return value;
  throw new ValidationError(`${field.label} must be an http(s) or mailto link`, field.name);
}

function list(value: unknown): string[] {
  const items = Array.isArray(value) ? value : String(value).split(/[,\n]/);
  return items.map((v) => String(v).trim()).filter(Boolean);
}

/** Turn API or form input into the value to store. Returns null for "not set". */
export function coerce(field: Field, value: unknown): unknown {
  const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
  if (field.type === 'boolean') return value === true || value === 1 || value === 'true' || value === 'on';
  if (empty) {
    if (field.required) throw new ValidationError(`${field.label} is required`, field.name);
    if (field.type === 'list' || field.type === 'days') return [];
    return field.default ?? null;
  }
  switch (field.type) {
    case 'number':
    case 'ref': {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new ValidationError(`${field.label} must be a number`, field.name);
      if (field.min !== undefined && n < field.min) throw new ValidationError(`${field.label} must be at least ${field.min}`, field.name);
      if (field.max !== undefined && n > field.max) throw new ValidationError(`${field.label} must be at most ${field.max}`, field.name);
      return n;
    }
    case 'select': {
      if (!field.options!.some(([v]) => v === value)) {
        throw new ValidationError(`${field.label} must be one of ${field.options!.map(([v]) => v).join(', ')}`, field.name);
      }
      return value;
    }
    case 'datetime': {
      const ms = typeof value === 'number' ? value : Date.parse(String(value));
      if (Number.isNaN(ms)) throw new ValidationError(`${field.label} is not a valid date`, field.name);
      return new Date(ms).toISOString();
    }
    case 'list':
      return list(value);
    case 'days':
      return [...new Set(list(value).map(Number))].filter((d) => d >= 0 && d <= 6).sort();
    case 'json': {
      if (typeof value !== 'string') return value;
      try {
        return JSON.parse(value);
      } catch {
        throw new ValidationError(`${field.label} is not valid JSON`, field.name);
      }
    }
    case 'url':
    case 'image':
      return webUrl(String(value).trim(), field);
    default: {
      const text = String(value).trim();
      if ((field.name === 'key' || field.name === 'slug') && !KEY.test(text)) {
        throw new ValidationError(`${field.label} may only use letters, numbers, - and _`, field.name);
      }
      return text;
    }
  }
}
