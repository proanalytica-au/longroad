import type { ReportRow, Totals } from '@/lib/reports';
import { REPORT_COLUMNS } from '@/lib/reports';

const number = new Intl.NumberFormat('en');

export function Stats({ totals }: { totals: Totals }) {
  const tiles: [string, string][] = [
    ['Views', number.format(totals.views)],
    ['Clicks', number.format(totals.clicks)],
    ['Click rate', `${totals.ctr}%`],
    ['Viewability', `${totals.viewability}%`],
    ['Hovers', number.format(totals.hovers)],
  ];
  return (
    <dl className="tiles">
      {tiles.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

/** One series, one colour; the table below carries the exact figures. */
export function DailyChart({ rows, title }: { rows: ReportRow[]; title: string }) {
  if (!rows.length) return <p className="muted">Nothing recorded in this period.</p>;
  const max = Math.max(1, ...rows.map((r) => r.views));
  const width = 720;
  const height = 160;
  const step = width / rows.length;
  const bar = Math.max(1, Math.min(24, step - 2));
  return (
    <figure className="chart">
      <figcaption>{title} <span className="muted">peak {number.format(max)}</span></figcaption>
      <svg viewBox={`0 0 ${width} ${height + 18}`} role="img" aria-label={title}>
        <line x1="0" x2={width} y1={height} y2={height} className="axis" />
        {rows.map((r, i) => {
          const h = (r.views / max) * (height - 4);
          const x = i * step + (step - bar) / 2;
          const radius = Math.min(4, bar / 2, h);
          return (
            <g key={r.key} className="bar">
              <rect x={i * step} y="0" width={step} height={height} fill="transparent" />
              {h > 0 && <path d={`M${x},${height}v${-(h - radius)}q0,${-radius} ${radius},${-radius}h${bar - 2 * radius}q${radius},0 ${radius},${radius}v${h - radius}z`} />}
              <title>{`${r.label}: ${number.format(r.views)} views, ${number.format(r.clicks)} clicks`}</title>
            </g>
          );
        })}
        <text x="0" y={height + 14}>{rows[0].label}</text>
        {rows.length > 1 && <text x={width} y={height + 14} textAnchor="end">{rows[rows.length - 1].label}</text>}
      </svg>
    </figure>
  );
}

export function ReportTable({ rows, heading }: { rows: ReportRow[]; heading: string }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>{REPORT_COLUMNS.map(([key, title]) => <th key={key} className={key === 'label' ? '' : 'num'}>{key === 'label' ? heading : title}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {REPORT_COLUMNS.map(([key]) => (
                <td key={key} className={key === 'label' ? '' : 'num'}>{typeof row[key] === 'number' ? number.format(row[key] as number) : row[key]}</td>
              ))}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={REPORT_COLUMNS.length} className="muted">No data</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
