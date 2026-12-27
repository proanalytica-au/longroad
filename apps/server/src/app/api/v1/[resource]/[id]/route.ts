import { api, resourceName } from '@/lib/api';
import type { Row } from '@/lib/db';
import { failure, json, readJson, withApi } from '@/lib/http';

type Context = { params: Promise<{ resource: string; id: string }> };

async function target({ params }: Context) {
  const { resource, id } = await params;
  return { resource: resourceName(resource), id: Number(id) };
}

export const GET = (request: Request, context: Context) =>
  withApi(request, async () => {
    const { resource, id } = await target(context);
    const data = api.get(resource, id);
    return data ? json({ data }) : failure(404, 'Not found');
  });

export const PATCH = (request: Request, context: Context) =>
  withApi(request, async () => {
    const { resource, id } = await target(context);
    if (!api.get(resource, id)) return failure(404, 'Not found');
    return json({ data: api.update(resource, id, await readJson<Row>(request, 500_000)) });
  });

export const DELETE = (request: Request, context: Context) =>
  withApi(request, async () => {
    const { resource, id } = await target(context);
    return api.delete(resource, id) ? json({ deleted: true }) : failure(404, 'Not found');
  });
