import { tokenRole } from '@/lib/api-auth';
import { failure, json, readJson } from '@/lib/http';
import { handleMcp } from '@/lib/mcp';

export const GET = () => new Response(null, { status: 405, headers: { Allow: 'POST' } });

export async function POST(request: Request) {
  const role = tokenRole(request);
  if (!role) return failure(401, 'Send Authorization: Bearer <api token>');
  let message: unknown;
  try {
    message = await readJson(request, 500_000);
  } catch (error) {
    return failure(400, (error as Error).message);
  }
  const reply = handleMcp(message, role);
  return reply ? json(reply) : new Response(null, { status: 202 });
}
