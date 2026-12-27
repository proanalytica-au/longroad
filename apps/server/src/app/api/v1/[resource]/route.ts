import { api, resourceName } from '@/lib/api';
import { json, readJson, withApi } from '@/lib/http';
import type { Row } from '@/lib/db';

type Context = { params: Promise<{ resource: string }> };

export const GET = (request: Request, { params }: Context) =>
  withApi(request, async () =>
    json({ data: api.list(resourceName((await params).resource), Object.fromEntries(new URL(request.url).searchParams)) }),
  );

export const POST = (request: Request, { params }: Context) =>
  withApi(request, async () =>
    json({ data: api.create(resourceName((await params).resource), await readJson<Row>(request, 500_000)) }, 201),
  );
