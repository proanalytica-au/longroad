import Link from 'next/link';
import { utcToZoned } from '@longroad/core';
import { names } from '@/lib/crud';
import type { Row } from '@/lib/db';
import { timezoneFor } from '@/lib/forms';
import { RESOURCES, type ResourceName } from '@/lib/resources';

export function RecordTable({ resource, rows }: { resource: ResourceName; rows: Row[] }) {
  const definition = RESOURCES[resource];
  const columns = definition.list.map((n) => definition.fields.find((f) => f.name === n)!);
  const lookups = new Map(columns.filter((c) => c.type === 'ref').map((c) => [c.name, names(c.ref!)]));

  const show = (row: Row, column: (typeof columns)[number]) => {
    const value = row[column.name];
    if (column.type === 'ref') return lookups.get(column.name)!.get(value) ?? value;
    if (column.type === 'datetime') return value ? utcToZoned(Date.parse(value), timezoneFor(row)).replace('T', ' ') : '—';
    if (column.type === 'select') return column.options!.find(([v]) => v === value)?.[1].split(':')[0] ?? value;
    return Array.isArray(value) ? value.join(', ') : (value ?? '—');
  };

  if (!rows.length) return <p className="muted">No {definition.title.toLowerCase()} yet.</p>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>{columns.map((c) => <th key={c.name}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={row.archived ? 'muted' : undefined}>
              {columns.map((c, i) => (
                <td key={c.name}>{i === 0 ? <Link href={`/${resource}/${row.id}`}>{show(row, c)}</Link> : show(row, c)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
