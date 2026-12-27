import { refreshTraffic } from '@/app/(admin)/actions';
import { source, trafficError, trafficSummary } from '@/lib/cloudflare';
import { all } from '@/lib/db';
import { dateRange, totals } from '@/lib/reports';

const number = new Intl.NumberFormat('en');

/** Shown once a network has Cloudflare details. Ad figures and site figures stay side by side, not mixed. */
export function SiteTraffic() {
  const networks = all('SELECT * FROM networks ORDER BY name').filter((n) => source(n));
  if (!networks.length) return null;
  const configured = Boolean(process.env.CLOUDFLARE_API_TOKEN);
  return (
    <>
      <h2>Site traffic (Cloudflare, last 30 days)</h2>
      {!configured && <p className="error">Set CLOUDFLARE_API_TOKEN on the server and restart to read analytics.</p>}
      {networks.map((n) => {
        const range = dateRange(30, n.timezone);
        const traffic = trafficSummary(n.id, range.from, range.to);
        const error = trafficError(n.id);
        const views = totals({ ...range, network: n.id }).views;
        return (
          <div key={n.id} className="card">
            <strong>{n.name}</strong>{' '}
            <span className="muted">{source(n) === 'web-analytics' ? 'Web Analytics' : 'zone traffic, which includes some bots'}</span>
            {traffic ? (
              <dl className="tiles">
                <div><dt>Site page views</dt><dd>{number.format(traffic.pageViews)}</dd></div>
                <div><dt>Visits</dt><dd>{number.format(traffic.visits)}</dd></div>
                <div><dt>Ad views per page view</dt><dd>{(views / traffic.pageViews).toFixed(2)}</dd></div>
                <div><dt>Days measured</dt><dd>{traffic.days}</dd></div>
              </dl>
            ) : <p className="muted">No data yet.</p>}
            {error && <p className="error">{error}</p>}
          </div>
        );
      })}
      {configured && <form action={refreshTraffic}><button className="secondary">Refresh from Cloudflare</button></form>}
    </>
  );
}
