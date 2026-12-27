import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { RESOURCES, type Field, type ResourceName } from './resources';

export const dataDir = () => resolve(/* turbopackIgnore: true */ process.env.LONGROAD_DATA_DIR ?? 'data');

export type Row = Record<string, any>;

const columnType = (field: Field) =>
  field.type === 'number' ? 'REAL' : field.type === 'boolean' || field.type === 'ref' ? 'INTEGER' : 'TEXT';

/** Columns that exist beside the editable fields. */
const EXTRA: Partial<Record<ResourceName, string[]>> = {
  advertisers: ['report_token TEXT'],
  report_schedules: ['last_run_at TEXT', 'last_error TEXT'],
};

const UNIQUE: Partial<Record<ResourceName, string>> = { networks: 'slug', zones: 'network_id, key' };

const FIXED = `
CREATE TABLE IF NOT EXISTS stats (
  day TEXT, hour INTEGER, kind TEXT, network_id INTEGER, zone_id INTEGER, advertiser_id INTEGER,
  campaign_id INTEGER, ad_id INTEGER, device TEXT, country TEXT, city TEXT, count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, hour, kind, network_id, zone_id, advertiser_id, campaign_id, ad_id, device, country, city)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS stats_advertiser ON stats (advertiser_id, day);
CREATE TABLE IF NOT EXISTS page_stats (
  day TEXT, advertiser_id INTEGER, campaign_id INTEGER, ad_id INTEGER, path TEXT, kind TEXT,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, advertiser_id, campaign_id, ad_id, path, kind)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS campaign_totals (campaign_id INTEGER PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS seen_events (nonce TEXT, kind TEXT, at INTEGER, PRIMARY KEY (nonce, kind)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS static_choices (zone_id INTEGER, seed TEXT, pos INTEGER, ad_id INTEGER, campaign_id INTEGER, at INTEGER, PRIMARY KEY (zone_id, seed, pos));
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'admin', created_at TEXT);
CREATE TABLE IF NOT EXISTS api_tokens (id INTEGER PRIMARY KEY, name TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, role TEXT NOT NULL DEFAULT 'admin', created_at TEXT, last_used_at TEXT);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS site_traffic (
  network_id INTEGER, day TEXT, source TEXT, page_views INTEGER NOT NULL, visits INTEGER NOT NULL,
  countries TEXT, devices TEXT, fetched_at TEXT, PRIMARY KEY (network_id, day, source)
) WITHOUT ROWID;
`;

function migrate(db: DatabaseSync) {
  for (const [table, resource] of Object.entries(RESOURCES) as [ResourceName, (typeof RESOURCES)[ResourceName]][]) {
    const columns = [
      ...resource.fields.map((f) => {
        const ref = f.type === 'ref' ? ` REFERENCES ${f.ref}(id) ON DELETE CASCADE` : '';
        return `"${f.name}" ${columnType(f)}${ref}`;
      }),
      'created_at TEXT',
      ...(EXTRA[table] ?? []),
    ];
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${columns.join(', ')})`);
    // New fields appear in existing databases without a hand-written migration.
    const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const column of columns) {
      const name = column.split(' ')[0].replaceAll('"', '');
      if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column.split(' REFERENCES')[0]}`);
    }
    const unique = UNIQUE[table];
    if (unique) db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${table}_unique ON ${table} (${unique})`);
  }
  db.exec(FIXED);
}

export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

// Next.js may evaluate this module more than once, so the handle lives on globalThis.
const store = globalThis as unknown as { longroadDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!store.longroadDb) {
    mkdirSync(dataDir(), { recursive: true });
    store.longroadDb = openDatabase(join(dataDir(), 'longroad.db'));
  }
  return store.longroadDb;
}

/** Point the app at a throwaway database (tests). */
export function useDatabase(database: DatabaseSync) {
  store.longroadDb = database;
}

export const all = <T = Row>(sql: string, ...params: SQLInputValue[]) => db().prepare(sql).all(...params) as T[];
export const get = <T = Row>(sql: string, ...params: SQLInputValue[]) => db().prepare(sql).get(...params) as T | undefined;
export const run = (sql: string, ...params: SQLInputValue[]) => db().prepare(sql).run(...params);

export function transaction<T>(work: () => T): T {
  db().exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db().exec('COMMIT');
    return result;
  } catch (error) {
    db().exec('ROLLBACK');
    throw error;
  }
}
