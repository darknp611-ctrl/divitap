import * as WebBrowser from 'expo-web-browser';
import {
  avatarPaths,
  hasPasswordLogin,
  nextAvatarPath,
  parseAuthUrl,
  parseAvatar,
  type AvatarVisibility,
} from '@divitap/core';
import { getAppSetting, setAppSetting } from './localDb';
import { dropPictures, pictureUri, storePicture } from './pictures';
import { exchangeAuthCode, getCurrentSession, getSupabaseClient } from './supabaseClient';

const CALLBACK = 'divitap://auth-callback';

export interface MyProfile {
  /** As stored: `preset:<n>`, a file in the avatars bucket, or null for the initial. */
  readonly avatar: string | null;
  /** What to draw: `preset:<n>` or the photo itself. */
  readonly picture: string | null;
  readonly visibility: AvatarVisibility;
  readonly viewers: readonly string[];
}
export const NO_PROFILE: MyProfile = { avatar: null, picture: null, visibility: 'private', viewers: [] };

/** Pictures other people let this account see, by user id: a premade one as it is, a photo as a file. */
type SharedPictures = Readonly<Record<string, { readonly avatar: string; readonly file?: string }>>;

function requireClient() {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  return sb;
}

async function requireUser() {
  const session = await getCurrentSession();
  if (!session) throw new Error('Not signed in');
  return session.user;
}

let googleSignInOpen = false;
/** Android hands the return link to the app as well; its one-time code must be used only once. */
export function isGoogleSignInOpen(): boolean {
  return googleSignInOpen;
}

/** Opens Google in a secure browser tab. False when the person closed it. */
export async function signInWithGoogle(): Promise<boolean> {
  const sb = requireClient();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: CALLBACK, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;
  googleSignInOpen = true;
  try {
    const result = await WebBrowser.openAuthSessionAsync(data.url, CALLBACK);
    if (result.type !== 'success') return false;
    const link = parseAuthUrl(result.url);
    if (link?.kind === 'code') {
      await exchangeAuthCode(link.code);
      return true;
    }
    if (link?.kind === 'error' && link.reason === 'access_denied') return false;
    throw new Error('Google sign-in did not return a code');
  } finally {
    googleSignInOpen = false;
  }
}

export interface AccountLogin {
  readonly hasPassword: boolean;
  /** The new address while an email change waits for its confirmation. */
  readonly pendingEmail: string | null;
}

export async function getAccountLogin(): Promise<AccountLogin> {
  const user = (await getCurrentSession())?.user;
  return { hasPassword: user ? hasPasswordLogin(user) : false, pendingEmail: user?.new_email ?? null };
}

/** Reads the account again, e.g. after the new email was confirmed on another device. */
export async function refreshAccount(): Promise<void> {
  const { error } = await requireClient().auth.refreshSession();
  if (error) throw error;
}

/** Throws invalid_credentials when the password is wrong. */
async function confirmPassword(password: string): Promise<void> {
  const user = await requireUser();
  if (!user.email || !hasPasswordLogin(user)) throw new Error('This account has no password');
  const { error } = await requireClient().auth.signInWithPassword({ email: user.email, password });
  if (error) throw error;
}

/** True when the new address still has to be confirmed by email. */
export async function changeEmail(newEmail: string, currentPassword: string): Promise<boolean> {
  await confirmPassword(currentPassword);
  const { data, error } = await requireClient().auth.updateUser({ email: newEmail }, { emailRedirectTo: CALLBACK });
  if (error) throw error;
  return data.user.email?.toLowerCase() !== newEmail.toLowerCase();
}

/** Also signs out every other device, so a stolen session ends with the old password. */
export async function changePassword(newPassword: string, currentPassword: string): Promise<void> {
  await confirmPassword(currentPassword);
  const sb = requireClient();
  const { error } = await sb.auth.updateUser({ password: newPassword });
  if (error) throw error;
  await sb.auth.signOut({ scope: 'others' });
}

const profileKey = (userId: string) => `my_profile_${userId}`;
const sharedKey = (userId: string) => `shared_pictures_${userId}`;

export async function getMyProfile(userId: string): Promise<MyProfile> {
  return (await getAppSetting<MyProfile>(profileKey(userId))) ?? NO_PROFILE;
}

export async function getSharedPictures(userId: string): Promise<Record<string, string>> {
  const saved = (await getAppSetting<SharedPictures>(sharedKey(userId))) ?? {};
  return Object.fromEntries(Object.entries(saved).flatMap(([id, p]) => {
    const picture = drawable(p);
    return picture ? [[id, picture]] : [];
  }));
}

const drawable = (p: SharedPictures[string]) => (parseAvatar(p.avatar)?.kind === 'preset' ? p.avatar : pictureUri(p.file));

export function readAsDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Picture could not be read'));
    reader.readAsDataURL(blob);
  });
}

async function loadPicture(avatar: string): Promise<string | null> {
  const parsed = parseAvatar(avatar);
  if (!parsed) return null;
  if (parsed.kind === 'preset') return avatar;
  const { data, error } = await requireClient().storage.from('avatars').download(parsed.path);
  // One missing file must not hold up the others; it is tried again at the next update.
  if (error) return null;
  // Always drawn as a JPEG, whatever the file says it is.
  return (await readAsDataUri(data)).replace(/^data:[^;,]*/, 'data:image/jpeg');
}

const PULL_EVERY_MS = 5 * 60_000;
let lastPull = { userId: '', atMs: 0 };

/** Downloads your own profile and the pictures shared with you. A photo is fetched only when it changed. */
export async function pullProfiles(): Promise<void> {
  const session = await getCurrentSession();
  if (!session) return;
  const userId = session.user.id;
  // The app syncs every 30 seconds; names and pictures change far less often.
  if (lastPull.userId === userId && Date.now() - lastPull.atMs < PULL_EVERY_MS) return;
  const db = requireClient().schema('divitap');

  const { data: row, error } = await db.from('profiles').select('avatar, avatar_visibility, avatar_viewers').eq('id', userId).maybeSingle();
  if (error) throw error;
  const mine = await getMyProfile(userId);
  const avatar = row?.avatar ?? null;
  await setAppSetting(profileKey(userId), {
    avatar,
    picture: avatar === mine.avatar && mine.picture ? mine.picture : avatar && (await loadPicture(avatar)),
    visibility: (row?.avatar_visibility as AvatarVisibility | undefined) ?? 'private',
    viewers: row?.avatar_viewers ?? [],
  } satisfies MyProfile);

  const { data: shared, error: sharedError } = await db.rpc('shared_avatars');
  if (sharedError) throw sharedError;
  const before = (await getAppSetting<SharedPictures>(sharedKey(userId))) ?? {};
  const next: Record<string, SharedPictures[string]> = {};
  for (const s of shared) {
    const old = before[s.user_id];
    if (old?.avatar === s.avatar && drawable(old)) {
      next[s.user_id] = old;
      continue;
    }
    const picture = await loadPicture(s.avatar);
    if (picture) next[s.user_id] = picture === s.avatar ? { avatar: s.avatar } : { avatar: s.avatar, file: storePicture(picture) };
  }
  // Someone who stopped sharing is not in the list, so their saved picture goes too.
  await setAppSetting(sharedKey(userId), next);
  const used = new Set(Object.values(next).map((p) => p.file));
  dropPictures(Object.values(before).map((p) => p.file).filter((f) => !used.has(f)));
  lastPull = { userId, atMs: Date.now() };
}

export interface ProfileChange {
  readonly name: string;
  /** Unchanged, a premade picture, a new photo (JPEG as base64), or none. */
  readonly picture: { readonly kind: 'keep' } | { readonly kind: 'preset'; readonly value: string } | { readonly kind: 'photo'; readonly base64: string } | { readonly kind: 'none' };
  readonly visibility: AvatarVisibility;
  readonly viewers: readonly string[];
}

export async function saveProfile(change: ProfileChange): Promise<void> {
  const sb = requireClient();
  const user = await requireUser();
  const mine = await getMyProfile(user.id);
  const files = sb.storage.from('avatars');
  let avatar = mine.avatar;
  let picture = mine.picture;
  if (change.picture.kind === 'photo') {
    avatar = nextAvatarPath(user.id, mine.avatar);
    picture = `data:image/jpeg;base64,${change.picture.base64}`;
    const bytes = Uint8Array.from(atob(change.picture.base64), (c) => c.charCodeAt(0));
    const { error } = await files.upload(avatar, bytes.buffer, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
  } else if (change.picture.kind !== 'keep') {
    avatar = change.picture.kind === 'preset' ? change.picture.value : null;
    picture = avatar;
  }

  const { error } = await sb.schema('divitap').rpc('save_my_profile', {
    p_name: change.name,
    ...(avatar ? { p_avatar: avatar } : {}),
    p_visibility: change.visibility,
    p_viewers: [...change.viewers],
  });
  if (error) throw error;
  await setAppSetting(profileKey(user.id), { avatar, picture, visibility: change.visibility, viewers: change.viewers } satisfies MyProfile);
  const { error: nameError } = await sb.auth.updateUser({ data: { divitap_name: change.name } });
  if (nameError) throw nameError;

  // The old photo is not needed any more. Nobody else can see it, so a failure only leaves it until the next change.
  const unused = avatarPaths(user.id).filter((p) => p !== avatar);
  if (change.picture.kind !== 'keep') await files.remove(unused);
}

/** Before an account is deleted: its photo has to go through the storage service. */
export async function removeMyPictures(): Promise<void> {
  const user = await requireUser();
  const { error } = await requireClient().storage.from('avatars').remove(avatarPaths(user.id));
  if (error) throw error;
}
