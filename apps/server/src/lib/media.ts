import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './db';
import { ValidationError } from './resources';
import { sha256 } from './tokens';

export const MEDIA_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const MAX_BYTES = 8 * 1024 * 1024;

/** Identify an image from its bytes. The uploaded name and content type are not trusted. */
export function inspectImage(b: Buffer): { ext: string; width?: number; height?: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { ext: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString('latin1', 0, 4) === 'GIF8') return { ext: 'gif', width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { ext: 'webp' };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
      if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc3) return { ext: 'jpg', height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    return { ext: 'jpg' };
  }
  return null;
}

export const mediaPath = (name: string) => join(dataDir(), 'uploads', name);

export function storeImage(bytes: Buffer) {
  if (bytes.length > MAX_BYTES) throw new ValidationError('Images must be 8 MB or smaller');
  // SVG is left out on purpose: it can carry script.
  const image = inspectImage(bytes);
  if (!image) throw new ValidationError('Only PNG, JPEG, GIF and WebP images can be uploaded');
  const name = `${sha256(bytes.toString('base64')).slice(0, 32)}.${image.ext}`;
  mkdirSync(join(dataDir(), 'uploads'), { recursive: true });
  writeFileSync(mediaPath(name), bytes);
  return { url: `media/${name}`, width: image.width, height: image.height };
}
