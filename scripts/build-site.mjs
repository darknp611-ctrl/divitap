// Copies site/ to dist/site with the public Supabase address and key filled in, ready for the gh-pages branch.
// Usage: node scripts/build-site.mjs   (reads EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY)
import { Buffer } from 'node:buffer';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Refuses anything but a key that is made to be public: a secret key on a web page would open the whole database. */
export function isPublicKey(key) {
  if (key.startsWith('sb_publishable_')) return true;
  try {
    return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon';
  } catch {
    return false;
  }
}

export function fillPage(html, url, key) {
  if (!/^https:\/\/[a-z0-9.-]+$/.test(url)) throw new Error('EXPO_PUBLIC_SUPABASE_URL must be an https address without a path');
  if (!isPublicKey(key) || !/^[\w.-]+$/.test(key)) throw new Error('EXPO_PUBLIC_SUPABASE_ANON_KEY is not a public key');
  return html.replaceAll('__SUPABASE_URL__', url).replaceAll('__SUPABASE_ANON_KEY__', key);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const file of ['.env', 'apps/mobile/.env']) if (existsSync(file)) process.loadEnvFile(file);
  cpSync('site', 'dist/site', { recursive: true });
  const page = 'dist/site/balance/index.html';
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
  writeFileSync(page, fillPage(readFileSync(page, 'utf8'), url, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? ''));
  console.log('Built dist/site');
}
