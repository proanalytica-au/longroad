import { api } from '@/lib/api';
import { failure, json, withApi } from '@/lib/http';

export const POST = (request: Request, { params }: { params: Promise<{ resource: string; id: string }> }) =>
  withApi(request, async () => {
    const { resource, id } = await params;
    if (resource !== 'campaigns') return failure(404, 'Only campaigns can be cloned');
    return json({ data: api.clone(Number(id)) }, 201);
  });
