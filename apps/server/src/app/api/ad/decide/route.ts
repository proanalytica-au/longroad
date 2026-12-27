import { serve, type DecideRequest } from '@/lib/delivery';
import { CORS, failure, json, readJson } from '@/lib/http';
import { rateLimit, visitor } from '@/lib/request';

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

export async function POST(request: Request) {
  const who = visitor(request.headers);
  if (!rateLimit(`decide:${who.ip}`, Number(process.env.LONGROAD_RATE_LIMIT ?? 3000))) return failure(429, 'Slow down', CORS);
  let body: DecideRequest;
  try {
    body = await readJson<DecideRequest>(request);
  } catch (error) {
    return failure(400, (error as Error).message, CORS);
  }
  const strings = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((s) => typeof s === 'string'));
  if (typeof body?.network !== 'string' || !Array.isArray(body.slots) || !strings(body.keywords)) {
    return failure(400, 'Expected { network, slots: [{ id, zone }] }', CORS);
  }
  if (!body.slots.every((s) => typeof s?.id === 'string' && typeof s.zone === 'string')) {
    return failure(400, 'Each slot needs an id and a zone', CORS);
  }
  const result = serve(body, who);
  return result ? json(result, 200, CORS) : failure(404, 'Unknown network', CORS);
}
