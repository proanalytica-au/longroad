import { notFound } from 'next/navigation';
import { DailyChart, ReportTable, Stats } from '@/components/report-view';
import { get } from '@/lib/db';
import { daily, dateRange, report, totals } from '@/lib/reports';

export const dynamic = 'force-dynamic';

/** The advertiser's own report. The unguessable link is the permission. Print it for a PDF. */
export default async function ClientReport({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { token } = await params;
  const advertiser = get(
    `SELECT v.*, n.name AS network, n.timezone FROM advertisers v JOIN networks n ON n.id = v.network_id WHERE v.report_token = ?`,
    token,
  );
  if (!advertiser) notFound();
  const query = await searchParams;
  const range = dateRange(30, advertiser.timezone);
  const filter = { from: query.from || range.from, to: query.to || range.to, advertiser: advertiser.id };
  const logo = advertiser.logo_url?.startsWith('media/') ? `/api/ad/${advertiser.logo_url}` : advertiser.logo_url;
  return (
    <main className="wide">
      <header className="page">
        <div>
          {logo && <img src={logo} alt="" style={{ maxHeight: 48 }} />}
          <h1>{advertiser.name}</h1>
          <span className="muted">Advertising on {advertiser.network}, {filter.from} to {filter.to}</span>
        </div>
        <a className="noprint" href={`/r/${token}/csv?from=${encodeURIComponent(filter.from)}&to=${encodeURIComponent(filter.to)}`}>Download CSV</a>
      </header>
      <form className="row card noprint">
        <label>From<input type="date" name="from" defaultValue={filter.from} /></label>
        <label>To<input type="date" name="to" defaultValue={filter.to} /></label>
        <button type="submit">Update</button>
      </form>
      <Stats totals={totals(filter)} />
      <div className="card"><DailyChart rows={daily(filter)} title="Views per day" /></div>
      <h2>Advertisements</h2>
      <ReportTable rows={report(filter, 'ad')} heading="Advertisement" />
      <h2>Campaigns</h2>
      <ReportTable rows={report(filter, 'campaign')} heading="Campaign" />
      <h2>Devices</h2>
      <ReportTable rows={report(filter, 'device')} heading="Device" />
      <h2>Top locations</h2>
      <ReportTable rows={report(filter, 'country').slice(0, 10)} heading="Country" />
      <p className="muted">A view is counted when the advertisement is shown in a browser; “viewable” when half of it was on screen for a second.</p>
    </main>
  );
}
