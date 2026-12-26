import { nextGroupPhotoPath, parseGroupLogo } from '@divitap/core';
import { readAsDataUri } from './account';
import { getAppSetting, setAppSetting, updateLocalGroupDetails, type LocalGroup } from './localDb';
import { dropPictures, pictureUri, storePicture } from './pictures';
import { getCurrentSession, getSupabaseClient } from './supabaseClient';

export interface GroupChange {
  readonly name: string;
  /** Unchanged, an icon or the letter in a colour (see groupMark), or a new photo (JPEG as base64). */
  readonly picture: { readonly kind: 'keep' } | { readonly kind: 'mark'; readonly value: string } | { readonly kind: 'photo'; readonly base64: string };
}

/** Group id -> the photo's file on this phone and the storage path it came from. */
type SavedPhotos = Readonly<Record<string, { readonly path: string; readonly file?: string }>>;
const KEY = 'group_photos';
const saved = async (): Promise<SavedPhotos> => (await getAppSetting<SavedPhotos>(KEY)) ?? {};

export async function getGroupPhotos(): Promise<Record<string, string>> {
  return Object.fromEntries(Object.entries(await saved()).flatMap(([id, p]) => {
    const uri = pictureUri(p.file);
    return uri ? [[id, uri]] : [];
  }));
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
    const before = await saved();
    await setAppSetting(KEY, { ...before, [group.id]: { path: logo, file: storePicture(`data:image/jpeg;base64,${change.picture.base64}`) } });
    dropPictures([before[group.id]?.file]);
    // The photo just replaced stays until the next change: other members still see it until this edit reaches them.
    const keep = [logo, group.logo];
    const old = Array.from({ length: 10 }, (_, i) => `${group.id}/g${i}.jpg`).filter((p) => !keep.includes(p));
    await files.remove(old).catch(() => undefined);
  } else if (change.picture.kind !== 'keep') {
    logo = change.picture.value;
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
    if (before[g.id]?.path === logo.path && pictureUri(before[g.id].file)) {
      next[g.id] = before[g.id];
      continue;
    }
    if (Date.now() - (failedAt.get(logo.path) ?? 0) < RETRY_MS) continue;
    const { data, error } = await files.download(logo.path);
    if (error) {
      failedAt.set(logo.path, Date.now());
      continue;
    }
    // Saved as a .jpg, whatever the file says it is.
    next[g.id] = { path: logo.path, file: storePicture(await readAsDataUri(data)) };
  }
  await setAppSetting(KEY, next);
  const used = new Set(Object.values(next).map((p) => p.file));
  dropPictures(Object.values(before).map((p) => p.file).filter((f) => !used.has(f)));
}
