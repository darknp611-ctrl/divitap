import { Directory, File, Paths } from 'expo-file-system';
import { createUuidV4 } from '../utils/formatting';

/** Pictures that can be downloaded again. The phone may clear this folder when it runs out of space. */
const folder = () => new Directory(Paths.cache, 'pictures');

/** Saves a data URI as a file and returns its name. The full path is not stored: iOS changes it on every update. */
export function storePicture(dataUri: string): string {
  const dir = folder();
  dir.create({ intermediates: true, idempotent: true });
  // A new name every time, so the screen never shows an older picture it remembers by path.
  const file = new File(dir, `${createUuidV4()}.jpg`);
  file.create();
  file.write(dataUri.slice(dataUri.indexOf(',') + 1), { encoding: 'base64' });
  return file.name;
}

/** What an Image can draw, or null when the file is gone. */
export function pictureUri(name: string | undefined): string | null {
  if (!name) return null;
  const file = new File(folder(), name);
  return file.exists ? file.uri : null;
}

export function dropPictures(names: readonly (string | undefined)[]): void {
  for (const name of names) {
    if (!name) continue;
    const file = new File(folder(), name);
    if (file.exists) file.delete();
  }
}

export function clearPictures(): void {
  const dir = folder();
  if (dir.exists) dir.delete();
}
