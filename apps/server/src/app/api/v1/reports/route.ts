import { api } from '@/lib/api';
import { json, withApi } from '@/lib/http';
import { csv } from '@/lib/reports';

export const GET = (request: Request) =>
  withApi(request, () => {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const result = api.report(query);
    if (query.format !== 'csv') return json(result);
    return new Response(csv(result.rows), { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
  });
