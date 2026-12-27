import { get } from '@/lib/db';
import { failure, NO_STORE } from '@/lib/http';
import { read } from '@/lib/tracking';

/** HTML creatives are sandboxed by header too, so opening the URL directly is no more dangerous. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const impression = read(token);
  const ad = impression && get<{ html: string | null }>(`SELECT html FROM advertisements WHERE id = ? AND type = 'html'`, impression.a);
  if (!ad?.html) return failure(404, 'No creative');
  const markup = ad.html
    .replaceAll('%%CLICK_URL%%', `../c/${token}`)
    .replaceAll('%%CACHEBUSTER%%', String(Date.now()));
  return new Response(
    `<!doctype html><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;overflow:hidden}</style>${markup}`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox',
        ...NO_STORE,
      },
    },
  );
}
