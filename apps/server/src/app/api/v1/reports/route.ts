import { api } from '@/lib/api';
import { json, withApi } from '@/lib/http';
import { pdfResponse, reportPdf } from '@/lib/pdf';
import { csv, period } from '@/lib/reports';

export const GET = (request: Request) =>
  withApi(request, async () => {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const result = api.report(query);
    if (query.format === 'pdf') return pdfResponse(await reportPdf({ ...result.filter, ...period(result.filter.from, result.filter.to) }));
    if (query.format !== 'csv') return json(result);
    return new Response(csv(result.rows), { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
  });
