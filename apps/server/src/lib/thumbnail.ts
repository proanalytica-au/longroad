/** Turn a stored creative into something a PDF can hold (PNG or JPEG). */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import decodeWebp, { init as initWebp } from '@jsquash/webp/decode';
import { GifReader } from 'omggif';
import { PNG } from 'pngjs';
import { inspectImage, mediaPath } from './media';

const MAX_PIXELS = 16_000_000;

function toPng(width: number, height: number, rgba: Uint8Array | Uint8ClampedArray): Buffer {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  return PNG.sync.write(png);
}

let webpReady: Promise<void> | undefined;

function loadWebp() {
  webpReady ??= (async () => {
    // Looked up from the working directory too, because bundlers rewrite import.meta.url.
    const require = createRequire(`${process.cwd()}/package.json`);
    const wasm = await readFile(require.resolve('@jsquash/webp/codec/dec/webp_dec.wasm'));
    await initWebp(await WebAssembly.compile(wasm));
  })();
  return webpReady;
}

/**
 * Only images this server stored are read. An advertisement pointing at another host gets no
 * thumbnail, so making a report never makes the server fetch an outside address.
 */
export async function thumbnail(url: unknown): Promise<Buffer | null> {
  const name = /^media\/([a-f0-9]{32}\.(png|jpg|gif|webp))$/.exec(String(url ?? ''))?.[1];
  if (!name) return null;
  try {
    const bytes = await readFile(mediaPath(name));
    const image = inspectImage(bytes);
    if (!image || (image.width ?? 0) * (image.height ?? 0) > MAX_PIXELS) return null;
    if (image.ext === 'png' || image.ext === 'jpg') return bytes;
    if (image.ext === 'gif') {
      const gif = new GifReader(bytes);
      const frame = new Uint8Array(gif.width * gif.height * 4);
      gif.decodeAndBlitFrameRGBA(0, frame);
      return toPng(gif.width, gif.height, frame);
    }
    await loadWebp();
    const decoded = await decodeWebp(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return toPng(decoded.width, decoded.height, decoded.data);
  } catch (error) {
    console.error(`No thumbnail for ${name}:`, error);
    return null;
  }
}
