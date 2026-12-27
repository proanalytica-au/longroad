import { DailyChart, ReportTable, Stats } from '@/components/report-view';
import { api } from '@/lib/api';
import { names } from '@/lib/crud';
import { daily, GROUPS } from '@/lib/reports';

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const query = await searchParams;
  const { filter, group, totals, rows } = api.report({ group: 'campaign', ...query });
  const selects = [
    ['network', 'Network', names('networks')],
    ['advertiser', 'Advertiser', names('advertisers')],
    ['campaign', 'Campaign', names('campaigns')],
    ['ad', 'Advertisement', names('advertisements')],
    ['zone', 'Zone', names('zones')],
  ] as const;
  return (
    <>
      <header className="page">
        <h1>Reports</h1>
        <span>
          <a href={`/reports/pdf?${new URLSearchParams({ ...query, group })}`}>Download PDF</a> ·{' '}
          <a href={`/reports/export?${new URLSearchParams({ ...query, group })}`}>Download CSV</a>
        </span>
      </header>
      <form className="row card noprint">
        <label>From<input type="date" name="from" defaultValue={filter.from} /></label>
        <label>To<input type="date" name="to" defaultValue={filter.to} /></label>
        {selects.map(([key, label, options]) => (
          <label key={key}>{label}
            <select name={key} defaultValue={String(filter[key] ?? '')}>
              <option value="">All</option>
              {[...options].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        ))}
        <label>Break down by
          <select name="group" defaultValue={group}>
            {[...Object.keys(GROUPS), 'page'].map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <button type="submit">Run</button>
      </form>
      <Stats totals={totals} />
      <div className="card"><DailyChart rows={daily(filter)} title="Views per day" /></div>
      <ReportTable rows={rows} heading={group[0].toUpperCase() + group.slice(1)} />
    </>
  );
}
