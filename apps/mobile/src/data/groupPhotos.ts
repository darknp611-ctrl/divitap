import { nextGroupPhotoPath, parseGroupLogo } from '@divitap/core';
import { readAsDataUri } from './account';
import { getAppSetting, setAppSetting, updateLocalGroupDetails, type LocalGroup } from './localDb';
import { getCurrentSession, getSupabaseClient } from './supabaseClient';

export interface GroupChange {
  readonly name: string;
  /** Unchanged, an app icon ('icon:<n>'), a new photo (JPEG as base64), or the letter. */
  readonly picture: { readonly kind: 'keep' } | { readonly kind: 'icon'; readonly value: string } | { readonly kind: 'photo'; readonly base64: string } | { readonly kind: 'none' };
}

/** Group id -> the photo on this phone and the storage path it came from. */
type SavedPhotos = Readonly<Record<string, { readonly path: string; readonly picture: string }>>;
const KEY = 'group_photos';
const saved = async (): Promise<SavedPhotos> => (await getAppSetting<SavedPhotos>(KEY)) ?? {};

export async function getGroupPhotos(): Promise<Record<string, string>> {
  return Object.fromEntries(Object.entries(await saved()).map(([id, p]) => [id, p.picture]));
}

/** A name or an icon works offline. A photo is uploaded first, so a failed upload changes nothing. */
export async function saveGroupDetails(group: LocalGroup, change: GroupChange): Promise<void> {
  let logo = group.logo;
  if (change.picture.kind === 'photo') {
    const files = getSupabaseClient()?.storage.from('group-photos');
    if (!files) throw new Error('Not configured');
    logo = nextGroupPhotoPath(group.id, group.logo);
    const bytes = Uint8Array.from(atob(change.picture.base64), (c) => c.charCodeAt(0));
    const { error } = await files.upload(logo, bytes.buffer, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
    await setAppSetting(KEY, { ...(await saved()), [group.id]: { path: logo, picture: `data:image/jpeg;base64,${change.picture.base64}` } });
    // The photo just replaced stays until the next change: other members still see it until this edit reaches them.
    const keep = [logo, group.logo];
    const old = Array.from({ length: 10 }, (_, i) => `${group.id}/g${i}.jpg`).filter((p) => !keep.includes(p));
    await files.remove(old).catch(() => undefined);
  } else if (change.picture.kind !== 'keep') {
    logo = change.picture.kind === 'icon' ? change.picture.value : null;
  }
  await updateLocalGroupDetails(group.id, { name: change.name, logo });
}

const RETRY_MS = 5 * 60_000;
const failedAt = new Map<string, number>();

/** Downloads photos that are new or changed, and drops those no longer in use. */
export async function pullGroupPhotos(groups: readonly LocalGroup[]): Promise<void> {
  const files = (await getCurrentSession()) && getSupabaseClient()?.storage.from('group-photos');
  if (!files) return;
  const before = await saved();
  const next: Record<string, SavedPhotos[string]> = {};
  for (const g of groups) {
    const logo = parseGroupLogo(g.id, g.logo);
    if (logo?.kind !== 'photo' || g.archivedAt !== null) continue;
    if (before[g.id]?.path === logo.path) {
      next[g.id] = before[g.id];
      continue;
    }
    if (Date.now() - (failedAt.get(logo.path) ?? 0) < RETRY_MS) continue;
    const { data, error } = await files.download(logo.path);
    if (error) {
      failedAt.set(logo.path, Date.now());
      continue;
    }
    // Always drawn as a JPEG, whatever the file says it is.
    next[g.id] = { path: logo.path, picture: (await readAsDataUri(data)).replace(/^data:[^;,]*/, 'data:image/jpeg') };
  }
  await setAppSetting(KEY, next);
}
