import { Buffer } from 'node:buffer';
import { expect, it } from 'vitest';
import { fillPage } from '../build-site.mjs';

const jwt = (role) => `h.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.s`;

it('puts only a public key on the page', () => {
  expect(fillPage('__SUPABASE_URL__|__SUPABASE_ANON_KEY__', 'https://x.example', 'sb_publishable_a')).toBe('https://x.example|sb_publishable_a');
  expect(fillPage('__SUPABASE_ANON_KEY__', 'https://x.example', jwt('anon'))).toBe(jwt('anon'));
  for (const bad of [jwt('service_role'), 'sb_secret_a', '', "sb_publishable_';alert(1)//"]) {
    expect(() => fillPage('', 'https://x.example', bad)).toThrow('public key');
  }
  expect(() => fillPage('', "https://x.example'; x", 'sb_publishable_a')).toThrow('https address');
});
