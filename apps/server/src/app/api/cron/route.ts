import { tokenRole } from '@/lib/api-auth';
import { failure, json } from '@/lib/http';
import { publicUrl } from '@/lib/request';
import { runDueReports } from '@/lib/schedules';

export async function POST(request: Request) {
  if (tokenRole(request) !== 'admin') return failure(401, 'Admin token required');
  return json(await runDueReports(publicUrl(request)));
}
