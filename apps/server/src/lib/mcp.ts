import { api, resourceName } from './api';
import { GROUPS } from './reports';
import { RESOURCES } from './resources';

const resource = { type: 'string', enum: Object.keys(RESOURCES) };
const id = { type: 'integer' };
const object = (properties: object, required: string[] = []) => ({ type: 'object', properties, required });

const fieldGuide = Object.entries(RESOURCES)
  .map(([key, r]) => `${key}: ${r.fields.map((f) => `${f.name}${f.required ? '*' : ''}${f.options ? `(${f.options.map(([v]) => v).join('|')})` : ''}`).join(', ')}`)
  .join('\n');

const TOOLS = [
  { name: 'list', write: false, description: 'List ad server records.', inputSchema: object({ resource, where: { type: 'object' } }, ['resource']) },
  { name: 'get', write: false, description: 'Get one record.', inputSchema: object({ resource, id }, ['resource', 'id']) },
  { name: 'create', write: true, description: `Create a record. Fields (* required):\n${fieldGuide}`, inputSchema: object({ resource, data: { type: 'object' } }, ['resource', 'data']) },
  { name: 'update', write: true, description: 'Change some fields of a record.', inputSchema: object({ resource, id, data: { type: 'object' } }, ['resource', 'id', 'data']) },
  { name: 'delete', write: true, description: 'Permanently delete a record and everything under it.', inputSchema: object({ resource, id }, ['resource', 'id']) },
  {
    name: 'report',
    write: false,
    description: 'Delivery statistics. Dates are YYYY-MM-DD and default to the last 30 days.',
    inputSchema: object({
      group: { type: 'string', enum: [...Object.keys(GROUPS), 'page'] },
      from: { type: 'string' },
      to: { type: 'string' },
      network: id,
      advertiser: id,
      campaign: id,
      ad: id,
      zone: id,
    }),
  },
];

function call(name: string, args: any) {
  switch (name) {
    case 'list':
      return api.list(resourceName(args.resource), args.where);
    case 'get':
      return api.get(resourceName(args.resource), Number(args.id)) ?? null;
    case 'create':
      return api.create(resourceName(args.resource), args.data ?? {});
    case 'update':
      return api.update(resourceName(args.resource), Number(args.id), args.data ?? {});
    case 'delete':
      return { deleted: api.delete(resourceName(args.resource), Number(args.id)) };
    case 'report':
      return api.report(args);
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

/** A minimal stateless Model Context Protocol server: one JSON-RPC message in, one out. */
export function handleMcp(message: any, role: 'admin' | 'viewer'): object | null {
  const { id: requestId, method, params } = message ?? {};
  if (requestId === undefined) return null; // notification
  const reply = (result: object) => ({ jsonrpc: '2.0', id: requestId, result });
  const tools = TOOLS.filter((t) => role === 'admin' || !t.write);
  if (method === 'initialize') {
    return reply({
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'longroad', version: '0.1.0' },
    });
  }
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: tools.map(({ write: _, ...tool }) => tool) });
  if (method === 'tools/call') {
    try {
      if (!tools.some((t) => t.name === params?.name)) throw new Error(`Tool not available: ${params?.name}`);
      return reply({ content: [{ type: 'text', text: JSON.stringify(call(params.name, params.arguments ?? {})) }] });
    } catch (error) {
      return reply({ isError: true, content: [{ type: 'text', text: (error as Error).message }] });
    }
  }
  return { jsonrpc: '2.0', id: requestId, error: { code: -32601, message: `Unknown method ${method}` } };
}
