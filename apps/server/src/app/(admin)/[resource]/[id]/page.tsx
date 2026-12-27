import Link from 'next/link';
import { notFound } from 'next/navigation';
import { utcToZoned } from '@longroad/core';
import { ConfirmButton, RecordForm, type FormField } from '@/components/forms';
import { find, names } from '@/lib/crud';
import type { Row } from '@/lib/db';
import { timezoneFor } from '@/lib/forms';
import { coerce, isResource, RESOURCES } from '@/lib/resources';
import { deleteRecord } from '../../actions';
import { AdExtras, AdvertiserExtras, CampaignExtras, ZoneExtras } from './extras';

export default async function Edit({ params, searchParams }: { params: Promise<{ resource: string; id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { resource, id } = await params;
  if (!isResource(resource) || resource === 'placements') notFound();
  const definition = RESOURCES[resource];
  const isNew = id === 'new';
  const record: Row | undefined = isNew ? undefined : find(resource, Number(id));
  if (!isNew && !record) notFound();

  const values: Row = record
    ? { ...record }
    : {
        ...Object.fromEntries(definition.fields.map((f) => [f.name, f.default !== undefined ? coerce(f, f.default) : ''])),
        ...(await searchParams),
      };
  const timezone = timezoneFor(values);
  for (const field of definition.fields) {
    if (field.type === 'datetime' && values[field.name]) values[field.name] = utcToZoned(Date.parse(values[field.name]), timezone);
  }
  const fields: FormField[] = definition.fields.map((f) =>
    f.type === 'ref' ? { ...f, choices: [...names(f.ref!)].map(([v, label]) => [String(v), label]) } : f,
  );

  return (
    <>
      <header className="page">
        <h1>{record ? (record.name ?? `${definition.singular} ${record.id}`) : `New ${definition.singular}`}</h1>
        <Link href={`/${resource}`}>All {definition.title.toLowerCase()}</Link>
      </header>
      <RecordForm
        key={`${resource}-${id}`}
        resource={resource}
        id={record ? record.id : null}
        fields={fields}
        values={values}
        timezone={timezone}
      />
      {record && resource === 'zones' && <ZoneExtras zone={record} />}
      {record && resource === 'advertisements' && <AdExtras ad={record} />}
      {record && resource === 'campaigns' && <CampaignExtras campaign={record} />}
      {record && resource === 'advertisers' && <AdvertiserExtras advertiser={record} />}
      {record && (
        <div style={{ marginTop: 32 }}>
          <ConfirmButton
            action={deleteRecord.bind(null, resource, record.id)}
            message={`Delete this ${definition.singular} and everything under it? Recorded statistics are kept.`}
          >
            Delete {definition.singular}
          </ConfirmButton>
        </div>
      )}
    </>
  );
}
