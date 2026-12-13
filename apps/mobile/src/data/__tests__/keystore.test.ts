import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ key: null as string | null }));
vi.mock('expo-secure-store', () => ({}));
vi.mock('../../native/divitapCapture', () => ({
  divitapCapture: { generateRandomHexKey: () => native.key },
}));

import { secureRandomHex } from '../keystore';

describe('secureRandomHex', () => {
  beforeEach(() => {
    native.key = null;
  });

  it('uses the native generator when it returns enough hex', () => {
    native.key = 'AB'.repeat(32);
    expect(secureRandomHex(16)).toBe('ab'.repeat(16));
  });

  it('falls back to Web Crypto and returns the requested length', () => {
    const a = secureRandomHex(16);
    const b = secureRandomHex(16);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });

  it('ignores a short or malformed native value', () => {
    native.key = 'xyz';
    expect(secureRandomHex(16)).toMatch(/^[0-9a-f]{32}$/);
  });
});
