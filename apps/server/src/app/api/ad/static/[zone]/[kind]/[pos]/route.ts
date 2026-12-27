import { failure, NO_STORE } from '@/lib/http';
import { countStatic, staticPlacement } from '@/lib/newsletter';
import { publicUrl, rateLimit, visitor } from '@/lib/request';

const BLANK_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export async function GET(request: Request, { params }: { params: Promise<{ zone: string; kind: string; pos: string }> }) {
  const { zone, kind, pos } = await params;
  if (kind !== 'image' && kind !== 'click') return failure(404, 'Not found');
  const placement = staticPlacement(Number(zone), Number(pos), new URL(request.url).searchParams.get('seed'));
  const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, ...NO_STORE } });
  const who = visitor(request.headers);

  if (kind === 'click') {
    if (!placement?.click_url) return failure(404, 'Nothing to link to');
    const key = `static:${who.ip}:${request.headers.get('user-agent')}:${zone}:${pos}`;
    if (!who.isBot && rateLimit(key, 1, 10_000)) countStatic(placement, 'click', who);
    return redirect(placement.click_url);
  }
  if (!placement?.image_url) {
    return new Response(BLANK_GIF, { headers: { 'Content-Type': 'image/gif', ...NO_STORE } });
  }
  countStatic(placement, 'view', who);
  const image = placement.image_url.startsWith('media/') ? `${publicUrl(request)}/api/ad/${placement.image_url}` : placement.image_url;
  return redirect(image);
}
