import { randomBytes } from 'node:crypto';
import { all, get, run, transaction, type Row } from './db';
import { coerce, RESOURCES, ValidationError, type ResourceName } from './resources';

const JSON_TYPES = new Set(['json', 'list', 'days']);

/** Database row -> API object. */
export function decode(resource: ResourceName, row: Row): Row {
  const out: Row = { ...row };
  for (const f of RESOURCES[resource].fields) {
    const value = row[f.name];
    if (f.type === 'boolean') out[f.name] = !!value;
    else if (JSON_TYPES.has(f.type)) {
      out[f.name] = value ? JSON.parse(value) : f.type === 'json' ? null : [];
    }
  }
  return out;
}

export function list(resource: ResourceName, where: Row = {}): Row[] {
  const fields = new Set(['id', ...RESOURCES[resource].fields.map((f) => f.name)]);
  const filters = Object.entries(where).filter(([k, v]) => fields.has(k) && v !== undefined && v !== '');
  const clause = filters.length ? `WHERE ${filters.map(([k]) => `"${k}" = ?`).join(' AND ')}` : '';
  return all(`SELECT * FROM ${resource} ${clause} ORDER BY id DESC`, ...filters.map(([, v]) => v as string)).map((r) =>
    decode(resource, r),
  );
}

export function find(resource: ResourceName, id: number): Row | undefined {
  const row = get(`SELECT * FROM ${resource} WHERE id = ?`, id);
  return row && decode(resource, row);
}

/** Rules that span more than one field or record. */
function check(resource: ResourceName, record: Row) {
  if (resource === 'networks') {
    try {
      new Intl.DateTimeFormat('en', { timeZone: record.timezone });
    } catch {
      throw new ValidationError(`Unknown time zone "${record.timezone}"`, 'timezone');
    }
  }
  if (resource === 'campaigns') {
    if (record.start_at && record.end_at && record.end_at <= record.start_at) {
      throw new ValidationError('End must be after start', 'end_at');
    }
    if (record.pacing === 'even' && !(record.impression_target && record.end_at)) {
      throw new ValidationError('Even pacing needs an impression target and an end date', 'pacing');
    }
    if (record.geo && !(Array.isArray(record.geo) && record.geo.every((g: Row) => g?.mode === 'include' || g?.mode === 'exclude'))) {
      throw new ValidationError('Geotargeting must be a list of rules with mode "include" or "exclude"', 'geo');
    }
    if (record.targets && !Object.values(record.targets).every(Array.isArray)) {
      throw new ValidationError('Each custom target needs a list of values', 'targets');
    }
  }
  if (resource === 'placements') {
    const networks = get(
      `SELECT
        (SELECT v.network_id FROM campaigns c JOIN advertisers v ON v.id = c.advertiser_id WHERE c.id = ?) AS campaign,
        (SELECT v.network_id FROM advertisements a JOIN advertisers v ON v.id = a.advertiser_id WHERE a.id = ?) AS ad,
        (SELECT network_id FROM zones WHERE id = ?) AS zone,
        (SELECT advertiser_id FROM campaigns WHERE id = ?) AS campaign_owner,
        (SELECT advertiser_id FROM advertisements WHERE id = ?) AS ad_owner`,
      record.campaign_id,
      record.advertisement_id,
      record.zone_id,
      record.campaign_id,
      record.advertisement_id,
    )!;
    if (networks.campaign_owner !== networks.ad_owner) {
      throw new ValidationError('The advertisement belongs to a different advertiser than the campaign', 'advertisement_id');
    }
    if (networks.campaign !== networks.zone) {
      throw new ValidationError('The zone belongs to a different network', 'zone_id');
    }
  }
}

/** Create (no id) or partially update a record. */
export function save(resource: ResourceName, input: Row, id?: number): Row {
  return transaction(() => {
    const existing = id === undefined ? undefined : find(resource, id);
    if (id !== undefined && !existing) throw new ValidationError(`No ${RESOURCES[resource].singular} ${id}`);

    const record: Row = {};
    for (const field of RESOURCES[resource].fields) {
      if (existing && !(field.name in input)) {
        record[field.name] = existing[field.name];
        continue;
      }
      const value = coerce(field, input[field.name] ?? (existing ? undefined : field.default));
      if (field.type === 'ref' && value !== null && !get(`SELECT 1 FROM ${field.ref} WHERE id = ?`, value as number)) {
        throw new ValidationError(`${field.label} ${value} does not exist`, field.name);
      }
      record[field.name] = value;
    }
    check(resource, record);

    const names = RESOURCES[resource].fields.map((f) => f.name);
    const values = RESOURCES[resource].fields.map((f) => {
      const value = record[f.name] as any;
      if (value === null || value === undefined) return null;
      if (JSON_TYPES.has(f.type)) return JSON.stringify(value);
      return typeof value === 'boolean' ? Number(value) : value;
    });

    try {
      if (existing) {
        run(`UPDATE ${resource} SET ${names.map((n) => `"${n}" = ?`).join(', ')} WHERE id = ?`, ...values, id!);
        return find(resource, id!)!;
      }
      const extraNames = ['created_at'];
      const extraValues = [new Date().toISOString()];
      if (resource === 'advertisers') {
        extraNames.push('report_token');
        extraValues.push(randomBytes(18).toString('base64url'));
      }
      const columns = [...names, ...extraNames];
      const result = run(
        `INSERT INTO ${resource} (${columns.map((n) => `"${n}"`).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        ...values,
        ...extraValues,
      );
      return find(resource, Number(result.lastInsertRowid))!;
    } catch (error) {
      if (String(error).includes('UNIQUE constraint')) throw new ValidationError('That key is already in use', 'key');
      throw error;
    }
  });
}

export function remove(resource: ResourceName, id: number): boolean {
  return run(`DELETE FROM ${resource} WHERE id = ?`, id).changes > 0;
}

/** Copy a campaign and its placements. The copy starts paused. */
export function cloneCampaign(id: number): Row {
  const source = find('campaigns', id);
  if (!source) throw new ValidationError(`No campaign ${id}`);
  const copy = save('campaigns', { ...source, name: `${source.name} (copy)`, paused: true });
  for (const placement of list('placements', { campaign_id: id })) {
    save('placements', { ...placement, campaign_id: copy.id });
  }
  return copy;
}

/** id -> display name for reference dropdowns and tables. */
export function names(resource: ResourceName): Map<number, string> {
  return new Map(all(`SELECT id, name FROM ${resource} ORDER BY name`).map((r) => [r.id, r.name]));
}
