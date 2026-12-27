import { get } from '@/lib/db';
import { csv, dateRange, report } from '@/lib/reports';

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const advertiser = get('SELECT id FROM advertisers WHERE report_token = ?', (await params).token);
  if (!advertiser) return new Response('Not found', { status: 404 });
  const query = new URL(request.url).searchParams;
  const range = dateRange(30);
  const filter = { from: query.get('from') || range.from, to: query.get('to') || range.to, advertiser: advertiser.id };
  return new Response(csv(report(filter, 'ad')), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="advertising-report.csv"' },
  });
}
