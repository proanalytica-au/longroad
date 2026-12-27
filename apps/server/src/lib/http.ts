import { tokenRole } from './api-auth';
import { ValidationError } from './resources';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '86400',
};

export const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };

export const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(data, { status, headers: { ...NO_STORE, ...headers } });

export const failure = (status: number, error: string, headers: HeadersInit = {}) => json({ error }, status, headers);

export async function readJson<T>(request: Request, limit = 64_000): Promise<T> {
  const text = await request.text();
  if (text.length > limit) throw new ValidationError('Request is too large');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ValidationError('Body must be JSON');
  }
}

/** REST handler wrapper: bearer auth, role check and error mapping. */
export async function withApi(request: Request, work: () => Promise<Response> | Response): Promise<Response> {
  const role = tokenRole(request);
  if (!role) return failure(401, 'Send Authorization: Bearer <api token>');
  if (role !== 'admin' && request.method !== 'GET') return failure(403, 'This token is read only');
  try {
    return await work();
  } catch (error) {
    if (error instanceof ValidationError) return json({ error: error.message, field: error.field }, 422);
    console.error(error);
    return failure(500, 'Internal error');
  }
}
