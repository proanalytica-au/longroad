import { get } from '@/lib/db';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export function GET() {
  get('SELECT 1');
  return json({ ok: true });
}
