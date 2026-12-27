import { failure, NO_STORE } from '@/lib/http';
import { rateLimit, visitor } from '@/lib/request';
import { destination, read, record } from '@/lib/tracking';

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const impression = read((await params).token);
  const target = impression && destination(impression.a);
  if (!impression || !target) return failure(404, 'Unknown link');
  const who = visitor(request.headers);
  // Repeated clicks from one reader in quick succession are one click.
  const key = `click:${who.ip}:${request.headers.get('user-agent')}:${impression.a}`;
  if (!who.isBot && rateLimit(key, 1, 10_000)) record(impression, 'click');
  return new Response(null, {
    status: 302,
    headers: { Location: target, ...NO_STORE, 'Referrer-Policy': 'no-referrer-when-downgrade', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}
