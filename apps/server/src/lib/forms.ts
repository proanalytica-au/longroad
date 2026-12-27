import { zonedToUtc } from '@longroad/core';
import { get, type Row } from './db';
import { storeImage } from './media';
import { RESOURCES, ValidationError, type ResourceName } from './resources';

/** The network time zone that applies to a record being edited. */
export function timezoneFor(data: Row): string {
  const row = data.advertiser_id
    ? get('SELECT n.timezone FROM advertisers v JOIN networks n ON n.id = v.network_id WHERE v.id = ?', Number(data.advertiser_id))
    : data.network_id
      ? get('SELECT timezone FROM networks WHERE id = ?', Number(data.network_id))
      : undefined;
  return row?.timezone ?? 'UTC';
}

/** Dashboard form -> the same shape the API accepts. */
export async function fromForm(resource: ResourceName, form: FormData): Promise<Row> {
  const data: Row = {};
  const measured: Row = {};
  const timezone = timezoneFor(Object.fromEntries(form));
  for (const field of RESOURCES[resource].fields) {
    if (field.type === 'boolean') data[field.name] = form.has(field.name);
    else if (field.type === 'days') data[field.name] = form.getAll(field.name);
    else if (field.type === 'image') {
      const file = form.get(`${field.name}:file`);
      if (file instanceof File && file.size) {
        const stored = storeImage(Buffer.from(await file.arrayBuffer()));
        data[field.name] = stored.url;
        if (field.name === 'image_url') Object.assign(measured, { width: stored.width, height: stored.height });
      } else data[field.name] = form.get(field.name) ?? '';
    } else {
      const value = String(form.get(field.name) ?? '');
      if (field.type === 'datetime' && value) {
        const ms = zonedToUtc(value, timezone);
        if (Number.isNaN(ms)) throw new ValidationError(`${field.label} is not a valid date`, field.name);
        data[field.name] = new Date(ms).toISOString();
      } else data[field.name] = value;
    }
  }
  // The uploaded image's size fills whichever dimension was left blank.
  for (const side of ['width', 'height']) {
    if (measured[side] && !data[side]) data[side] = measured[side];
  }
  return data;
}
