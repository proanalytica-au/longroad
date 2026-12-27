import { syncTraffic, trafficError, trafficSummary } from '@/lib/cloudflare';
import { all } from '@/lib/db';
import { json, withApi } from '@/lib/http';
import { period } from '@/lib/reports';

/** Stored site traffic for each network. POST fetches from Cloudflare first (admin token). */
export const GET = (request: Request) =>
  withApi(request, () => {
    const query = new URL(request.url).searchParams;
    return json(
      all('SELECT id, slug, timezone FROM networks ORDER BY id').map((network) => {
        const { from, to } = period(query.get('from'), query.get('to'), network.timezone);
        return { network: network.slug, from, to, traffic: trafficSummary(network.id, from, to), error: trafficError(network.id) ?? null };
      }),
    );
  });

export const POST = (request: Request) => withApi(request, async () => json(await syncTraffic()));
