import { notFound } from 'next/navigation';
import { DailyChart, ReportTable, Stats } from '@/components/report-view';
import { trafficSummary } from '@/lib/cloudflare';
import { get } from '@/lib/db';
import { daily, period, report, totals } from '@/lib/reports';

export const dynamic = 'force-dynamic';

/** The advertiser's own report. The unguessable link is the permission. */
export default async function ClientReport({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { token } = await params;
  const advertiser = get(
    `SELECT v.*, n.name AS network, n.timezone, n.share_traffic FROM advertisers v JOIN networks n ON n.id = v.network_id WHERE v.report_token = ?`,
    token,
  );
  if (!advertiser) notFound();
  const query = await searchParams;
  const filter = { ...period(query.from, query.to, advertiser.timezone), advertiser: advertiser.id };
  const dates = `from=${filter.from}&to=${filter.to}`;
  const ads = report(filter, 'ad');
  const traffic = advertiser.share_traffic ? trafficSummary(advertiser.network_id, filter.from, filter.to) : null;
  const number = new Intl.NumberFormat('en');
  const logo = advertiser.logo_url?.startsWith('media/') ? `/api/ad/${advertiser.logo_url}` : advertiser.logo_url;
  return (
    <main className="wide">
      <header className="page">
        <div>
          {logo && <img src={logo} alt="" style={{ maxHeight: 48 }} />}
          <h1>{advertiser.name}</h1>
          <span className="muted">Advertising on {advertiser.network}, {filter.from} to {filter.to}</span>
        </div>
        <span className="noprint">
          <a href={`/r/${token}/pdf?${dates}`}>Download PDF</a> · <a href={`/r/${token}/csv?${dates}`}>Download CSV</a>
        </span>
      </header>
      <form className="row card noprint">
        <label>From<input type="date" name="from" defaultValue={filter.from} /></label>
        <label>To<input type="date" name="to" defaultValue={filter.to} /></label>
        <button type="submit">Update</button>
      </form>
      <Stats totals={totals(filter)} />
      <div className="card"><DailyChart rows={daily(filter)} title="Views per day" /></div>
      <h2>Advertisements</h2>
      <ReportTable rows={ads} heading="Advertisement" />
      {ads.length > 0 && (
        <p className="noprint">
          PDF for one advertisement: {ads.map((row, i) => <span key={row.key}>{i > 0 && ' · '}<a href={`/r/${token}/pdf?ad=${row.key}&${dates}`}>{row.label}</a></span>)}
        </p>
      )}
      <h2>Campaigns</h2>
      <ReportTable rows={report(filter, 'campaign')} heading="Campaign" />
      <h2>Devices</h2>
      <ReportTable rows={report(filter, 'device')} heading="Device" />
      <h2>Top locations</h2>
      <ReportTable rows={report(filter, 'country').slice(0, 10)} heading="Country" />
      {traffic && (
        <>
          <h2>Audience across {advertiser.network}</h2>
          <p>
            {number.format(traffic.pageViews)} page views and {number.format(traffic.visits)} visits over {traffic.days} days.{' '}
            <span className="muted">Whole-site estimates from Cloudflare, separate from the advertisement figures.</span>
          </p>
        </>
      )}
      <p className="muted">A view is counted when the advertisement is shown in a browser; “viewable” when half of it was on screen for a second.</p>
    </main>
  );
}
