import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { get, run } from './db';

let cached: string | undefined;

/** LONGROAD_SECRET, or one generated on first run and kept in the database. */
export function secret(): string {
  if (process.env.LONGROAD_SECRET) return process.env.LONGROAD_SECRET;
  if (!cached) {
    run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', 'secret', randomBytes(32).toString('hex'));
    cached = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'secret')!.value;
  }
  return cached;
}

const mac = (data: string, purpose: string) =>
  createHmac('sha256', secret()).update(`${purpose}.${data}`).digest('base64url').slice(0, 32);

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Signed, URL-safe payload. The purpose stops a token made for one thing being used for another. */
export function sign(payload: object, purpose: string): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${data}.${mac(data, purpose)}`;
}

export function verify<T>(token: string, purpose: string): T | null {
  const [data, signature] = token.split('.');
  if (!data || !signature || !safeEqual(signature, mac(data, purpose))) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString()) as T;
  } catch {
    return null;
  }
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`;
}

export function checkPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  return safeEqual(scryptSync(password, Buffer.from(salt, 'hex'), 32).toString('hex'), hash);
}
