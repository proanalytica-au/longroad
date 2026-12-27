import { api } from '@/lib/api';
import { csv } from '@/lib/reports';
import { currentUser } from '@/lib/session';

export async function GET(request: Request) {
  if (!(await currentUser())) return new Response('Sign in first', { status: 401 });
  const { rows, filter, group } = api.report(Object.fromEntries(new URL(request.url).searchParams));
  return new Response(csv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="report-${group}-${filter.from.replace(/[^\d-]/g, '')}-${filter.to.replace(/[^\d-]/g, '')}.csv"`,
    },
  });
}
