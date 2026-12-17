import * as SecureStore from 'expo-secure-store';
import { divitapCapture } from '../native/divitapCapture';

const DB_KEY_ALIAS = 'divitap_sqlcipher_key_v1';

/** Hex string from a secure random source: the native generator first, then Web Crypto. Never Math.random. */
export function secureRandomHex(byteCount = 32): string {
  const native = divitapCapture.generateRandomHexKey();
  if (native && /^[0-9a-f]+$/i.test(native) && native.length >= byteCount * 2) {
    return native.slice(0, byteCount * 2).toLowerCase();
  }
  const bytes = new Uint8Array(byteCount);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('Secure random generator unavailable on this runtime');
}

export async function getOrCreateDatabaseKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DB_KEY_ALIAS);
  if (existing && /^[0-9a-f]{64}$/i.test(existing)) {
    return existing;
  }

  const generated = secureRandomHex(32);
  await SecureStore.setItemAsync(DB_KEY_ALIAS, generated, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return generated;
}
