import { cloneCampaign, find, list, remove, save } from './crud';
import type { Row } from './db';
import { report, totals, type Filter, type Group, GROUPS, dateRange } from './reports';
import { isResource, RESOURCES, ValidationError, type ResourceName } from './resources';

/** The operations behind both the REST API and the MCP server. */
export const api = {
  list: (resource: ResourceName, where?: Row) => list(resource, where),
  get: (resource: ResourceName, id: number) => find(resource, id),
  create: (resource: ResourceName, data: Row) => save(resource, data),
  update: (resource: ResourceName, id: number, data: Row) => save(resource, data, id),
  delete: (resource: ResourceName, id: number) => remove(resource, id),
  clone: (id: number) => cloneCampaign(id),
  report(query: Row) {
    const group = (query.group ?? 'day') as Group;
    if (group !== 'page' && !Object.hasOwn(GROUPS, group)) throw new ValidationError(`Unknown group "${group}"`);
    const id = (value: unknown) => (value ? Number(value) : undefined);
    const range = dateRange(30);
    const filter: Filter = {
      from: String(query.from || range.from),
      to: String(query.to || range.to),
      network: id(query.network),
      advertiser: id(query.advertiser),
      campaign: id(query.campaign),
      ad: id(query.ad),
      zone: id(query.zone),
    };
    return { filter, group, totals: totals(filter), rows: report(filter, group) };
  },
};

export function resourceName(value: string): ResourceName {
  if (!isResource(value)) throw new ValidationError(`Unknown resource "${value}". Try ${Object.keys(RESOURCES).join(', ')}`);
  return value;
}
