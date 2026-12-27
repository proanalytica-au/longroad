'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { randomBytes } from 'node:crypto';
import { syncTraffic } from '@/lib/cloudflare';
import { cloneCampaign, find, remove, save } from '@/lib/crud';
import { get, run } from '@/lib/db';
import { fromForm } from '@/lib/forms';
import { isResource, ValidationError, type ResourceName } from '@/lib/resources';
import { addUser, requireAdmin, signOut } from '@/lib/session';
import { sha256 } from '@/lib/tokens';

export interface FormState {
  error?: string;
  field?: string;
  saved?: boolean;
  token?: string;
}

function problem(error: unknown): FormState {
  if (error instanceof ValidationError) return { error: error.message, field: error.field };
  console.error(error);
  return { error: (error as Error).message };
}

function checkResource(resource: string): asserts resource is ResourceName {
  if (!isResource(resource)) throw new Error('Unknown resource');
}

export async function saveRecord(resource: string, id: number | null, form: FormData): Promise<FormState> {
  await requireAdmin();
  checkResource(resource);
  let saved;
  try {
    saved = save(resource, await fromForm(resource, form), id ?? undefined);
  } catch (error) {
    return problem(error);
  }
  revalidatePath('/', 'layout');
  if (id === null) redirect(`/${resource}/${saved.id}`);
  return { saved: true };
}

export async function deleteRecord(resource: string, id: number) {
  await requireAdmin();
  checkResource(resource);
  remove(resource, id);
  revalidatePath('/', 'layout');
  redirect(`/${resource}`);
}

export async function duplicateCampaign(id: number) {
  await requireAdmin();
  const copy = cloneCampaign(id);
  redirect(`/campaigns/${copy.id}`);
}

/** Every ticked advertisement in every ticked zone. */
export async function addPlacements(campaignId: number, _state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const ads = form.getAll('ad').map(Number);
  const zones = form.getAll('zone').map(Number);
  if (!ads.length || !zones.length) return { error: 'Tick at least one advertisement and one zone' };
  try {
    for (const ad of ads) {
      for (const zone of zones) {
        const device = String(form.get('device') ?? 'all');
        const exists = get(
          'SELECT 1 FROM placements WHERE campaign_id = ? AND advertisement_id = ? AND zone_id = ? AND device = ?',
          campaignId,
          ad,
          zone,
          device,
        );
        if (!exists) save('placements', { campaign_id: campaignId, advertisement_id: ad, zone_id: zone, device });
      }
    }
  } catch (error) {
    return problem(error);
  }
  revalidatePath(`/campaigns/${campaignId}`);
  return { saved: true };
}

export async function removePlacement(id: number) {
  await requireAdmin();
  const placement = find('placements', id);
  if (!placement) return;
  remove('placements', id);
  revalidatePath(`/campaigns/${placement.campaign_id}`);
}

/** Failures are stored per network and shown beside its figures. */
export async function refreshTraffic() {
  await requireAdmin();
  await syncTraffic();
  revalidatePath('/');
}

export async function resetReportLink(advertiserId: number) {
  await requireAdmin();
  run('UPDATE advertisers SET report_token = ? WHERE id = ?', randomBytes(18).toString('base64url'), advertiserId);
  revalidatePath(`/advertisers/${advertiserId}`);
}

export async function createUser(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    const role = form.get('role') === 'viewer' ? 'viewer' : 'admin';
    addUser(String(form.get('email') ?? ''), String(form.get('password') ?? ''), role);
  } catch (error) {
    return { error: String(error).includes('UNIQUE') ? 'That email already has an account' : (error as Error).message };
  }
  revalidatePath('/settings');
  return { saved: true };
}

export async function deleteUser(id: number) {
  const me = await requireAdmin();
  if (me.id !== id) run('DELETE FROM users WHERE id = ?', id);
  revalidatePath('/settings');
}

export async function createToken(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const name = String(form.get('name') ?? '').trim();
  if (!name) return { error: 'Name the token' };
  const token = `lr_${randomBytes(24).toString('base64url')}`;
  run(
    'INSERT INTO api_tokens (name, hash, role, created_at) VALUES (?, ?, ?, ?)',
    name,
    sha256(token),
    form.get('role') === 'viewer' ? 'viewer' : 'admin',
    new Date().toISOString(),
  );
  revalidatePath('/settings');
  return { saved: true, token };
}

export async function revokeToken(id: number) {
  await requireAdmin();
  run('DELETE FROM api_tokens WHERE id = ?', id);
  revalidatePath('/settings');
}

export async function logout() {
  await signOut();
  redirect('/login');
}
