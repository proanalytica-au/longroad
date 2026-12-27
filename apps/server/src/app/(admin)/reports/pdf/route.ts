import { api } from '@/lib/api';
import { pdfResponse, reportPdf } from '@/lib/pdf';
import { period } from '@/lib/reports';
import { currentUser } from '@/lib/session';

export async function GET(request: Request) {
  if (!(await currentUser())) return new Response('Sign in first', { status: 401 });
  const { filter } = api.report(Object.fromEntries(new URL(request.url).searchParams));
  return pdfResponse(await reportPdf({ ...filter, ...period(filter.from, filter.to) }));
}
