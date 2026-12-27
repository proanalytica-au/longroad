import Link from 'next/link';
import { DailyChart, ReportTable, Stats } from '@/components/report-view';
import { SiteTraffic } from '@/components/site-traffic';
import { daily, dateRange, report, totals } from '@/lib/reports';
import { needsAttention } from '@/lib/status';

export default function Overview() {
  const range = dateRange(30);
  const attention = needsAttention();
  return (
    <>
      <header className="page">
        <h1>Overview</h1>
        <span className="muted">Last 30 days</span>
      </header>
      <Stats totals={totals(range)} />
      <div className="card"><DailyChart rows={daily(range)} title="Views per day" /></div>
      <SiteTraffic />
      <h2>Needs attention</h2>
      {attention.length ? (
        <ul>
          {attention.map((c) => (
            <li key={c.id}><Link href={`/campaigns/${c.id}`}>{c.name}</Link> ({c.advertiser}): {c.notes.join('; ')}</li>
          ))}
        </ul>
      ) : <p className="muted">No campaigns are ending soon or behind target.</p>}
      <h2>Zones</h2>
      <ReportTable rows={report(range, 'zone')} heading="Zone" />
    </>
  );
}
