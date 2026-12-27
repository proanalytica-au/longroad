import { get } from '@/lib/db';
import { pdfResponse, reportPdf } from '@/lib/pdf';
import { period } from '@/lib/reports';

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const advertiser = get('SELECT v.id, n.timezone FROM advertisers v JOIN networks n ON n.id = v.network_id WHERE v.report_token = ?', (await params).token);
  if (!advertiser) return new Response('Not found', { status: 404 });
  const query = new URL(request.url).searchParams;
  // A link holder may narrow to their own advertisement or campaign, never to anyone else's.
  const own = (table: 'advertisements' | 'campaigns', value: string | null) => {
    if (!value) return undefined;
    return get(`SELECT id FROM ${table} WHERE id = ? AND advertiser_id = ?`, Number(value), advertiser.id)?.id ?? null;
  };
  const ad = own('advertisements', query.get('ad'));
  const campaign = own('campaigns', query.get('campaign'));
  if (ad === null || campaign === null) return new Response('Not found', { status: 404 });
  const range = period(query.get('from'), query.get('to'), advertiser.timezone);
  return pdfResponse(await reportPdf({ ...range, advertiser: advertiser.id, ad, campaign }));
}
