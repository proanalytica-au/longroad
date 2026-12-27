/** Write a consistent copy of the database while the server is running. */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = resolve(process.env.LONGROAD_DATA_DIR ?? 'data');
mkdirSync(join(dir, 'backups'), { recursive: true });
const target = join(dir, 'backups', `longroad-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new DatabaseSync(join(dir, 'longroad.db'));
db.prepare('VACUUM INTO ?').run(target);
db.close();
console.log(target);
