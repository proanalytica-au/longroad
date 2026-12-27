import { get, run } from './db';
import { sha256 } from './tokens';

/** The role behind an Authorization: Bearer token, or null. */
export function tokenRole(request: Request): 'admin' | 'viewer' | null {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  const bootstrap = process.env.LONGROAD_API_TOKEN;
  if (bootstrap && sha256(token) === sha256(bootstrap)) return 'admin';
  const row = get<{ id: number; role: 'admin' | 'viewer' }>('SELECT id, role FROM api_tokens WHERE hash = ?', sha256(token));
  if (!row) return null;
  run('UPDATE api_tokens SET last_used_at = ? WHERE id = ?', new Date().toISOString(), row.id);
  return row.role;
}
