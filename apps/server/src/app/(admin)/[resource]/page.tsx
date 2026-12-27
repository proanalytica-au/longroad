import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RecordTable } from '@/components/record-table';
import { list } from '@/lib/crud';
import { isResource, RESOURCES } from '@/lib/resources';

export default async function List({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: Promise<Record<string, string>> }) {
  const { resource } = await params;
  if (!isResource(resource) || resource === 'placements') notFound();
  return (
    <>
      <header className="page">
        <h1>{RESOURCES[resource].title}</h1>
        <Link href={`/${resource}/new`}>New {RESOURCES[resource].singular}</Link>
      </header>
      <RecordTable resource={resource} rows={list(resource, await searchParams)} />
    </>
  );
}
