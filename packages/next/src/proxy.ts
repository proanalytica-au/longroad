/**
 * Serve ads from your own domain: app/api/lr/[...path]/route.ts
 *
 *   export const { GET, POST } = createLongroadProxy({ server: process.env.LONGROAD_URL! });
 */
export interface ProxyOptions {
  /** Where the ad server answers, such as http://longroad:4400 inside Docker. */
  server: string;
  /** Matches LONGROAD_PROXY_SECRET on the server, so it trusts the visitor's location and address. */
  secret?: string;
}

const ALLOWED = new Set(['decide', 't', 'c', 'creative', 'media']);
const PASS = ['content-type', 'cache-control', 'location', 'content-security-policy', 'referrer-policy', 'x-content-type-options', 'x-robots-tag'];

const GEO: [string, string[]][] = [
  ['country', ['cf-ipcountry', 'x-vercel-ip-country']],
  ['region', ['cf-region-code', 'x-vercel-ip-country-region']],
  ['city', ['cf-ipcity', 'x-vercel-ip-city']],
  ['lat', ['cf-iplatitude', 'x-vercel-ip-latitude']],
  ['lon', ['cf-iplongitude', 'x-vercel-ip-longitude']],
];

export function createLongroadProxy({ server, secret }: ProxyOptions) {
  async function handle(request: Request, context: { params: Promise<{ path: string[] }> }): Promise<Response> {
    const { path } = await context.params;
    if (!ALLOWED.has(path[0]) || path.some((p) => p === '.' || p === '..')) return new Response('Not found', { status: 404 });

    const headers = new Headers();
    for (const name of ['user-agent', 'content-type', 'x-forwarded-for']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (secret) {
      headers.set('x-longroad-proxy', secret);
      for (const [name, sources] of GEO) {
        const value = sources.map((s) => request.headers.get(s)).find(Boolean);
        if (value) headers.set(`x-longroad-${name}`, value);
      }
      const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0];
      if (ip) headers.set('x-longroad-ip', ip.trim());
    }

    const target = `${server.replace(/\/$/, '')}/api/ad/${path.map(encodeURIComponent).join('/')}${new URL(request.url).search}`;
    try {
      const upstream = await fetch(target, {
        method: request.method,
        headers,
        body: request.method === 'POST' ? await request.text() : undefined,
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      const out = new Headers();
      for (const name of PASS) {
        const value = upstream.headers.get(name);
        if (value) out.set(name, value);
      }
      return new Response(upstream.body, { status: upstream.status, headers: out });
    } catch {
      return new Response('Ad server unavailable', { status: 502 });
    }
  }
  return { GET: handle, POST: handle };
}
