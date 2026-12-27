import { readFile } from 'node:fs/promises';
import { failure } from '@/lib/http';
import { MEDIA_TYPES, mediaPath } from '@/lib/media';

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const match = name.match(/^[a-f0-9]{32}\.(png|jpg|gif|webp)$/);
  if (!match) return failure(404, 'Not found');
  try {
    const bytes = await readFile(mediaPath(name));
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': MEDIA_TYPES[match[1]],
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
    });
  } catch {
    return failure(404, 'Not found');
  }
}
