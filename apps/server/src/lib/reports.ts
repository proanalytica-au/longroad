import { localTime } from '@longroad/core';
import { all, get } from './db';

export const GROUPS = {
  day: 'day',
  hour: 'hour',
  advertiser: 'advertiser_id',
  campaign: 'campaign_id',
  ad: 'ad_id',
  zone: 'zone_id',
  device: 'device',
  country: 'country',
  city: 'city',
} as const;
export type Group = keyof typeof GROUPS | 'page';

export interface Filter {
  from: string;
  to: string;
  network?: number;
  advertiser?: number;
  campaign?: number;
  ad?: number;
  zone?: number;
}

export interface Totals {
  requests: number;
  filled: number;
  served: number;
  views: number;
  viewable: number;
  hovers: number;
  clicks: number;
  /** Percentages, to two decimals. */
  ctr: number;
  viewability: number;
  fillRate: number;
}

export interface ReportRow extends Totals {
  key: string | number;
  label: string;
}

const COLUMNS = { network: 'network_id', advertiser: 'advertiser_id', campaign: 'campaign_id', ad: 'ad_id', zone: 'zone_id' } as const;

const SUMS = ['request:requests', 'filled:filled', 'served:served', 'view:views', 'viewable:viewable', 'hover:hovers', 'click:clicks']
  .map((pair) => {
    const [kind, name] = pair.split(':');
    return `COALESCE(SUM(CASE WHEN kind = '${kind}' THEN count END), 0) AS ${name}`;
  })
  .join(', ');

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 10_000) / 100 : 0);

const rates = <T extends Record<string, any>>(row: T) => ({
  ...row,
  ctr: percent(row.clicks, row.views),
  viewability: percent(row.viewable, row.views),
  fillRate: percent(row.filled, row.requests),
});

function where(filter: Filter, columns: (keyof typeof COLUMNS)[]) {
  const clauses = ['day >= ?', 'day <= ?'];
  const params: (string | number)[] = [filter.from, filter.to];
  for (const key of columns) {
    if (filter[key]) {
      clauses.push(`${COLUMNS[key]} = ?`);
      params.push(filter[key]!);
    }
  }
  return { sql: `WHERE ${clauses.join(' AND ')}`, params };
}

const LABEL_TABLE: Partial<Record<Group, string>> = {
  advertiser: 'advertisers',
  campaign: 'campaigns',
  ad: 'advertisements',
  zone: 'zones',
};

export function totals(filter: Filter): Totals {
  const w = where(filter, ['network', 'advertiser', 'campaign', 'ad', 'zone']);
  return rates(get(`SELECT ${SUMS} FROM stats ${w.sql}`, ...w.params)!) as unknown as Totals;
}

export function report(filter: Filter, group: Group): ReportRow[] {
  if (group === 'page') {
    const w = where(filter, ['advertiser', 'campaign', 'ad']);
    return all(`SELECT path AS key, ${SUMS} FROM page_stats ${w.sql} GROUP BY path ORDER BY views DESC LIMIT 500`, ...w.params).map(
      (r) => rates({ ...r, label: r.key }) as unknown as ReportRow,
    );
  }
  const column = GROUPS[group];
  const w = where(filter, ['network', 'advertiser', 'campaign', 'ad', 'zone']);
  const table = LABEL_TABLE[group];
  // Zone rows include requests; advertiser-level groups skip the rows that only count requests.
  const skip = table && group !== 'zone' ? ` AND ${column} != 0` : '';
  const order = group === 'day' || group === 'hour' ? column : 'views DESC';
  const rows = all(`SELECT ${column} AS key, ${SUMS} FROM stats ${w.sql}${skip} GROUP BY ${column} ORDER BY ${order}`, ...w.params);
  const labels = table ? new Map(all(`SELECT id, name FROM ${table}`).map((r) => [r.id, r.name])) : null;
  return rows.map((r) => {
    const label = labels
      ? (labels.get(r.key) ?? `Deleted ${group} ${r.key}`)
      : group === 'hour'
        ? `${String(r.key).padStart(2, '0')}:00`
        : String(r.key || 'Unknown');
    return rates({ ...r, label }) as unknown as ReportRow;
  });
}

const DAY = 86_400_000;

/**
 * The last `days` days. Stats are dated in each network's own time zone, so without a zone
 * the range ends on whichever network is furthest ahead.
 */
export function dateRange(days: number, timezone?: string, now = Date.now()) {
  const zones: string[] = timezone ? [timezone] : all('SELECT DISTINCT timezone FROM networks').map((r) => r.timezone);
  const to = (zones.length ? zones : ['UTC']).map((z) => localTime(now, z).date).sort().at(-1)!;
  const from = new Date(Date.parse(to) - (days - 1) * DAY).toISOString().slice(0, 10);
  return { from, to };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A requested period, falling back to the last 30 days for anything missing or malformed. */
export function period(from: unknown, to: unknown, timezone?: string) {
  const range = dateRange(30, timezone);
  const valid = (value: unknown, fallback: string) => (DATE.test(String(value)) && !Number.isNaN(Date.parse(String(value))) ? String(value) : fallback);
  return { from: valid(from, range.from), to: valid(to, range.to) };
}

/** One row per day including quiet ones, so a chart's time axis is honest. */
export function daily(filter: Filter): ReportRow[] {
  const rows = report(filter, 'day');
  if (!rows.length) return rows;
  const bounded = Date.parse(filter.to) - Date.parse(filter.from) <= 400 * DAY;
  const start = Date.parse(bounded ? filter.from : String(rows[0].key));
  const end = Date.parse(bounded ? filter.to : String(rows[rows.length - 1].key));
  const have = new Map(rows.map((r) => [r.key, r]));
  const blank = rates({ requests: 0, filled: 0, served: 0, views: 0, viewable: 0, hovers: 0, clicks: 0 });
  const out: ReportRow[] = [];
  for (let ms = start; ms <= end; ms += DAY) {
    const date = new Date(ms).toISOString().slice(0, 10);
    out.push(have.get(date) ?? { ...blank, key: date, label: date });
  }
  return out;
}

export const REPORT_COLUMNS: [keyof ReportRow, string][] = [
  ['label', 'Name'],
  ['served', 'Served'],
  ['views', 'Views'],
  ['viewable', 'Viewable'],
  ['hovers', 'Hovers'],
  ['clicks', 'Clicks'],
  ['ctr', 'CTR %'],
  ['viewability', 'Viewability %'],
];

export function csv(rows: ReportRow[], columns = REPORT_COLUMNS): string {
  const cell = (value: unknown) => {
    let text = String(value ?? '');
    // Stop spreadsheet programs running a name or page path as a formula.
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns.map(([, title]) => title), ...rows.map((r) => columns.map(([key]) => r[key]))]
    .map((line) => line.map(cell).join(','))
    .join('\n');
}
