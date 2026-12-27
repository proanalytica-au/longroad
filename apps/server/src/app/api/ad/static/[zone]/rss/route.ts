import { get } from '@/lib/db';
import { failure, NO_STORE } from '@/lib/http';
import { publicUrl } from '@/lib/request';

const escape = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One item per advertisement position, for "RSS merge" newsletter templates. */
export async function GET(request: Request, { params }: { params: Promise<{ zone: string }> }) {
  const zone = get('SELECT * FROM zones WHERE id = ? AND NOT archived', Number((await params).zone));
  if (!zone) return failure(404, 'No such zone');
  const seed = new URL(request.url).searchParams.get('seed');
  const query = seed ? `?seed=${encodeURIComponent(seed)}` : '';
  const base = `${publicUrl(request)}/api/ad/static/${zone.id}`;
  const items = Array.from({ length: zone.ad_count ?? 1 }, (_, i) => {
    const link = `${base}/click/${i}${query}`;
    const html = `<a href="${escape(link)}"><img src="${escape(`${base}/image/${i}${query}`)}" style="max-width:100%" alt="Advertisement"></a>`;
    return `<item><title>Advertisement</title><link>${escape(link)}</link><guid isPermaLink="false">${zone.id}-${i}-${escape(seed ?? '')}</guid><description>${escape(html)}</description></item>`;
  }).join('');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escape(zone.name)}</title><link>${escape(publicUrl(request))}</link><description>Newsletter advertising</description>${items}</channel></rss>`,
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', ...NO_STORE } },
  );
}
