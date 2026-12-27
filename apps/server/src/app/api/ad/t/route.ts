import { CORS, failure, readJson } from '@/lib/http';
import { rateLimit, visitor } from '@/lib/request';
import { EVENT_KINDS, read, record, type EventKind } from '@/lib/tracking';

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

export async function POST(request: Request) {
  const who = visitor(request.headers);
  const done = new Response(null, { status: 204, headers: CORS });
  if (who.isBot) return done;
  if (!rateLimit(`event:${who.ip}`, Number(process.env.LONGROAD_RATE_LIMIT ?? 3000))) return failure(429, 'Slow down', CORS);
  let body: { k: EventKind; t: string; name?: string };
  try {
    body = await readJson(request, 4_000);
  } catch (error) {
    return failure(400, (error as Error).message, CORS);
  }
  // Clicks are counted by the redirect, except when the page handles the click itself.
  const impression = typeof body?.t === 'string' ? read(body.t) : null;
  if (!impression || !EVENT_KINDS.includes(body.k)) return failure(400, 'Bad event', CORS);
  record(impression, body.k, Date.now(), body.name);
  return done;
}
