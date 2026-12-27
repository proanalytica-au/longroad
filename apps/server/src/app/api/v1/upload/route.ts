import { json, withApi } from '@/lib/http';
import { storeImage } from '@/lib/media';

/** POST the raw image bytes. Returns the value to put in image_url. */
export const POST = (request: Request) =>
  withApi(request, async () => json({ data: storeImage(Buffer.from(await request.arrayBuffer())) }, 201));
