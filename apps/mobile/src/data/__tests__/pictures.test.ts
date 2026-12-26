import { beforeEach, describe, expect, it, vi } from 'vitest';

const disk = new Map<string, string>();
vi.mock('expo-file-system', () => {
  const path = (parts: unknown[]) => parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = path(parts);
    }
    get name() {
      return this.uri.split('/').pop();
    }
    get exists() {
      return disk.has(this.uri);
    }
    create() {
      disk.set(this.uri, '');
    }
    write(content: string, opts: { encoding: string }) {
      disk.set(this.uri, `${opts.encoding}:${content}`);
    }
    delete() {
      disk.delete(this.uri);
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = path(parts);
    }
    get exists() {
      return [...disk.keys()].some((k) => k.startsWith(this.uri));
    }
    create() {}
    list() {
      return [...disk.keys()].filter((k) => k.startsWith(this.uri)).map((k) => new File(k));
    }
    delete() {
      for (const k of [...disk.keys()]) if (k.startsWith(this.uri)) disk.delete(k);
    }
  }
  return { File, Directory, Paths: { cache: { uri: 'cache:' } } };
});

import { clearPictures, dropPictures, pictureUri, storePicture } from '../pictures';

describe('pictures shared with this phone', () => {
  beforeEach(() => disk.clear());

  it('are kept as files, not as text in the settings', () => {
    const name = storePicture('data:image/png;base64,QUJD');
    expect(pictureUri(name)).toBe(`cache:/pictures/${name}`);
    expect([...disk.values()]).toEqual(['base64:QUJD']);
  });

  it('a file the phone cleared counts as missing', () => {
    const name = storePicture('data:image/jpeg;base64,QUJD');
    disk.clear();
    expect(pictureUri(name)).toBeNull();
  });

  it('those no longer shared are removed from the phone', () => {
    const a = storePicture('data:image/jpeg;base64,QQ==');
    const b = storePicture('data:image/jpeg;base64,Qg==');
    dropPictures([a]);
    expect(pictureUri(a)).toBeNull();
    expect(pictureUri(b)).not.toBeNull();
    clearPictures();
    expect(disk.size).toBe(0);
  });
});
