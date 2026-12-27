/** Client-ready PDF reports for an advertisement, a campaign, an advertiser or a whole network. */
import { localTime } from '@longroad/core';
import PDFDocument from 'pdfkit';
import { trafficSummary } from './cloudflare';
import { get, type Row } from './db';
import { daily, report, totals, type Filter, type ReportRow } from './reports';
import { thumbnail } from './thumbnail';

const PAGE = { width: 595.28, height: 841.89, margin: 40 };
const WIDTH = PAGE.width - PAGE.margin * 2;
const BOTTOM = PAGE.height - 56;
const INK = '#111827';
const MUTED = '#6b7280';
const LINE = '#e5e7eb';
const ACCENT = '#047857';
const SERIES = '#2878d6';

const number = new Intl.NumberFormat('en');

/** The built-in PDF fonts only cover Windows-1252, so anything else is replaced rather than garbled. */
const clean = (value: unknown) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu, '?');

type Doc = PDFKit.PDFDocument;

function write(doc: Doc, text: unknown, x: number, y: number, width: number, options: { size?: number; bold?: boolean; color?: string; align?: 'left' | 'right' } = {}) {
  const size = options.size ?? 9;
  doc
    .font(options.bold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(size)
    .fillColor(options.color ?? INK)
    .text(clean(text), x, y, { width, height: size * 1.3, ellipsis: true, align: options.align ?? 'left' });
}

/** Start a new page unless `height` still fits on this one. */
function room(doc: Doc, height: number) {
  if (doc.y + height <= BOTTOM) return false;
  doc.addPage();
  doc.y = PAGE.margin;
  return true;
}

function heading(doc: Doc, title: string, keepWith = 60) {
  room(doc, keepWith);
  const y = doc.y + 14;
  write(doc, title, PAGE.margin, y, WIDTH, { size: 12, bold: true });
  doc.y = y + 20;
}

function tiles(doc: Doc, items: [string, string][]) {
  const gap = 8;
  const width = (WIDTH - gap * (items.length - 1)) / items.length;
  const y = doc.y;
  items.forEach(([label, value], i) => {
    const x = PAGE.margin + i * (width + gap);
    doc.roundedRect(x, y, width, 46, 4).lineWidth(0.75).strokeColor(LINE).stroke();
    write(doc, label, x + 8, y + 8, width - 16, { size: 8, color: MUTED });
    write(doc, value, x + 8, y + 22, width - 16, { size: 15, bold: true });
  });
  doc.y = y + 46;
}

function chart(doc: Doc, rows: ReportRow[]) {
  if (!rows.length) {
    write(doc, 'Nothing recorded in this period.', PAGE.margin, doc.y, WIDTH, { color: MUTED });
    doc.y += 14;
    return;
  }
  const height = 90;
  const max = Math.max(1, ...rows.map((r) => r.views));
  room(doc, height + 28);
  write(doc, `Peak ${number.format(max)} views in a day`, PAGE.margin, doc.y, WIDTH, { size: 8, color: MUTED });
  const top = doc.y + 13;
  const step = WIDTH / rows.length;
  const bar = Math.max(0.5, Math.min(18, step * 0.8));
  rows.forEach((row, i) => {
    const h = (row.views / max) * height;
    if (h > 0) doc.rect(PAGE.margin + i * step + (step - bar) / 2, top + height - h, bar, h).fill(SERIES);
  });
  doc.moveTo(PAGE.margin, top + height).lineTo(PAGE.margin + WIDTH, top + height).lineWidth(0.75).strokeColor(LINE).stroke();
  write(doc, rows[0].label, PAGE.margin, top + height + 4, 100, { size: 8, color: MUTED });
  write(doc, rows[rows.length - 1].label, PAGE.margin + WIDTH - 100, top + height + 4, 100, { size: 8, color: MUTED, align: 'right' });
  doc.y = top + height + 16;
}

type Column = [title: string, width: number, value: (row: ReportRow) => string];

const METRICS: Column[] = [
  ['Views', 62, (r) => number.format(r.views)],
  ['Viewable', 62, (r) => number.format(r.viewable)],
  ['Hovers', 52, (r) => number.format(r.hovers)],
  ['Clicks', 52, (r) => number.format(r.clicks)],
  ['CTR %', 46, (r) => String(r.ctr)],
];

function table(doc: Doc, title: string, name: string, rows: ReportRow[]) {
  if (!rows.length) return;
  const first = WIDTH - METRICS.reduce((sum, [, width]) => sum + width, 0);
  const columns: Column[] = [[name, first, (r) => r.label], ...METRICS];
  const line = (values: string[], bold: boolean, color = INK) => {
    const y = doc.y;
    let x = PAGE.margin;
    columns.forEach(([, width], i) => {
      write(doc, values[i], x, y, width - 4, { size: 8.5, bold, color, align: i ? 'right' : 'left' });
      x += width;
    });
    doc.moveTo(PAGE.margin, y + 13).lineTo(PAGE.margin + WIDTH, y + 13).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = y + 17;
  };
  const header = () => line(columns.map(([t]) => t), true, MUTED);
  heading(doc, title);
  header();
  for (const row of rows) {
    if (room(doc, 17)) header();
    line(columns.map(([, , value]) => value(row)), false);
  }
}

/** Broadstreet-style creative block: what ran, next to how it did. */
async function creative(doc: Doc, row: ReportRow) {
  const ad = get('SELECT * FROM advertisements WHERE id = ?', row.key as number);
  const height = 78;
  room(doc, height + 10);
  const y = doc.y;
  const box = { width: 150, height };
  doc.rect(PAGE.margin, y, box.width, box.height).lineWidth(0.5).strokeColor(LINE).stroke();
  const image = await thumbnail(ad?.image_url);
  let drawn = false;
  if (image) {
    try {
      doc.image(image, PAGE.margin + 2, y + 2, { fit: [box.width - 4, box.height - 4], align: 'center', valign: 'center' });
      drawn = true;
    } catch (error) {
      console.error(`Could not place the image for advertisement ${row.key}:`, error);
    }
  }
  if (!drawn) write(doc, ad ? `${ad.type} advertisement` : 'Deleted', PAGE.margin, y + height / 2 - 6, box.width - 6, { color: MUTED, align: 'right' });
  const x = PAGE.margin + box.width + 14;
  const width = WIDTH - box.width - 14;
  write(doc, row.label, x, y + 2, width, { size: 11, bold: true });
  const size = ad?.width && ad?.height ? `${ad.width} × ${ad.height}` : null;
  write(doc, [size, ad?.click_url].filter(Boolean).join('   '), x, y + 18, width, { size: 8, color: MUTED });
  const figures: [string, string][] = [
    ['Views', number.format(row.views)],
    ['Hovers', number.format(row.hovers)],
    ['Clicks', number.format(row.clicks)],
    ['CTR', `${row.ctr}%`],
    ['Viewability', `${row.viewability}%`],
  ];
  figures.forEach(([label, value], i) => {
    const left = x + (width / figures.length) * i;
    write(doc, label, left, y + 42, width / figures.length, { size: 8, color: MUTED });
    write(doc, value, left, y + 55, width / figures.length, { size: 12, bold: true });
  });
  doc.y = y + height + 10;
}

function months(rows: ReportRow[]): ReportRow[] {
  const sums = new Map<string, ReportRow>();
  for (const row of rows) {
    const key = String(row.key).slice(0, 7);
    const sum = sums.get(key) ?? { ...row, key, label: key, requests: 0, filled: 0, served: 0, views: 0, viewable: 0, hovers: 0, clicks: 0 };
    for (const field of ['requests', 'filled', 'served', 'views', 'viewable', 'hovers', 'clicks'] as const) sum[field] += row[field];
    sum.ctr = sum.views ? Math.round((sum.clicks / sum.views) * 10_000) / 100 : 0;
    sums.set(key, sum);
  }
  return [...sums.values()];
}

/** Who the report is about, worked out from the narrowest thing the filter names. */
function subject(filter: Filter) {
  const ad = filter.ad ? get('SELECT * FROM advertisements WHERE id = ?', filter.ad) : undefined;
  const campaign = filter.campaign ? get('SELECT * FROM campaigns WHERE id = ?', filter.campaign) : undefined;
  const advertiserId = ad?.advertiser_id ?? campaign?.advertiser_id ?? filter.advertiser;
  const advertiser = advertiserId ? get('SELECT * FROM advertisers WHERE id = ?', advertiserId) : undefined;
  const networkId = advertiser?.network_id ?? filter.network;
  const network = networkId ? get('SELECT * FROM networks WHERE id = ?', networkId) : undefined;
  const named: Row | undefined = ad ?? campaign ?? advertiser ?? network;
  const kind = ad ? 'Advertisement' : campaign ? 'Campaign' : advertiser ? 'Advertiser' : 'Network';
  return { advertiser, network, kind, name: String(named?.name ?? 'All networks') };
}

export async function reportPdf(filter: Filter, now = Date.now()): Promise<{ filename: string; bytes: Buffer }> {
  const about = subject(filter);
  const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true, info: { Title: clean(`${about.name}: advertising report`) } });
  const chunks: Buffer[] = [];
  const finished = new Promise<void>((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', resolve);
    doc.on('error', reject);
  });

  doc.rect(0, 0, PAGE.width, 6).fill(ACCENT);
  write(doc, about.network?.name ?? 'Longroad', PAGE.margin, PAGE.margin, WIDTH, { size: 10, bold: true, color: ACCENT });
  write(doc, about.name, PAGE.margin, PAGE.margin + 18, WIDTH, { size: 20, bold: true });
  const owner = about.advertiser && about.kind !== 'Advertiser' ? ` for ${about.advertiser.name}` : '';
  write(doc, `${about.kind} report${owner}`, PAGE.margin, PAGE.margin + 45, WIDTH, { color: MUTED });
  write(doc, `${filter.from} to ${filter.to}`, PAGE.margin, PAGE.margin + 58, WIDTH, { color: MUTED });
  doc.y = PAGE.margin + 82;

  const sum = totals(filter);
  tiles(doc, [
    ['Views', number.format(sum.views)],
    ['Clicks', number.format(sum.clicks)],
    ['Click rate', `${sum.ctr}%`],
    ['Viewability', `${sum.viewability}%`],
    ['Hovers', number.format(sum.hovers)],
  ]);
  const days = daily(filter);
  heading(doc, 'Views per day', 150);
  chart(doc, days);

  const ads = about.advertiser ? report(filter, 'ad') : [];
  if (ads.length) {
    heading(doc, ads.length === 1 ? 'Advertisement' : 'Advertisements', 120);
    for (const row of ads) await creative(doc, row);
  }
  if (!about.advertiser) table(doc, 'Advertisers', 'Advertiser', report(filter, 'advertiser'));
  if (about.kind === 'Advertiser' || about.kind === 'Network') table(doc, 'Campaigns', 'Campaign', report(filter, 'campaign'));
  table(doc, 'Zones', 'Zone', report(filter, 'zone'));
  table(doc, 'Devices', 'Device', report(filter, 'device'));
  table(doc, 'Top locations', 'Country', report(filter, 'country').slice(0, 10));
  if (days.length > 62) table(doc, 'By month', 'Month', months(days));
  else table(doc, 'By day', 'Date', days);

  // The publisher decides whether advertisers see whole-site numbers.
  const traffic = about.network && (!about.advertiser || about.network.share_traffic) ? trafficSummary(about.network.id, filter.from, filter.to) : null;
  if (traffic) {
    heading(doc, `Audience across ${about.network!.name}`, 100);
    tiles(doc, [
      ['Site page views', number.format(traffic.pageViews)],
      ['Visits', number.format(traffic.visits)],
      ['Days measured', String(traffic.days)],
    ]);
    const countries = traffic.countries.slice(0, 5).map(([name, count]) => `${name} ${Math.round((count / traffic.pageViews) * 100)}%`);
    room(doc, 30);
    if (countries.length) write(doc, `Top countries: ${countries.join(', ')}`, PAGE.margin, doc.y + 8, WIDTH);
    write(doc, 'Whole-site estimates from Cloudflare. They are separate from the advertisement figures above.', PAGE.margin, doc.y + 2, WIDTH, { size: 8, color: MUTED });
    doc.y += 12;
  }

  room(doc, 30);
  write(doc, 'A view is counted when the advertisement is shown in a browser. “Viewable” means half of it was on screen for a second.', PAGE.margin, doc.y + 14, WIDTH, { size: 8, color: MUTED });

  const { start, count } = doc.bufferedPageRange();
  const generated = localTime(now, about.network?.timezone ?? 'UTC').date;
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    // Writing inside the bottom margin would otherwise start another page.
    doc.page.margins.bottom = 0;
    write(doc, `Generated ${generated}`, PAGE.margin, PAGE.height - 32, 200, { size: 8, color: MUTED });
    write(doc, `Page ${i + 1} of ${count}`, PAGE.margin + WIDTH - 100, PAGE.height - 32, 100, { size: 8, color: MUTED, align: 'right' });
  }
  doc.end();
  await finished;

  const slug = about.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
  return { filename: `${slug}-${filter.from}-to-${filter.to}.pdf`, bytes: Buffer.concat(chunks) };
}

export const pdfResponse = ({ filename, bytes }: { filename: string; bytes: Buffer }) =>
  new Response(new Uint8Array(bytes), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' },
  });
