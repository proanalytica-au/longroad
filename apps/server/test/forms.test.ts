import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, useDatabase } from '@/lib/db';
import { fromForm } from '@/lib/forms';

describe('dashboard forms', () => {
  it('takes blank dimensions from an uploaded image', async () => {
    process.env.LONGROAD_DATA_DIR = mkdtempSync(join(tmpdir(), 'longroad-'));
    useDatabase(openDatabase(':memory:'));
    const png = Buffer.alloc(32);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(728, 16);
    png.writeUInt32BE(90, 20);
    const form = new FormData();
    form.set('name', 'Strip');
    form.set('width', '');
    form.set('height', '');
    form.set('image_url:file', new File([new Uint8Array(png)], 'a.png'));
    expect(await fromForm('advertisements', form)).toMatchObject({ width: 728, height: 90 });
  });
});
