import { generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { accountHash, handler, type Env } from './index';

const ME = 'a0000000-0000-0000-0000-00000000000a';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const env: Env = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'x@y.test', private_key: privateKey }),
};
const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

let sub: Record<string, unknown>;
let owner: string | null;
let calls: { url: string; body: string }[];
const net = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url);
  calls.push({ url: u, body: String(init?.body ?? '') });
  const answer = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
  if (u.endsWith('/auth/v1/user')) return new Headers(init?.headers).get('authorization') === 'Bearer mine' ? answer({ id: ME }) : answer({}, 401);
  if (u.includes('oauth2')) return answer({ access_token: 'g' });
  if (u.includes('subscriptionsv2')) return answer(sub);
  if (u.endsWith(':acknowledge')) return answer({});
  if (u.endsWith('play_purchase_owner')) return answer(owner);
  if (u.endsWith('record_play_purchase')) return answer(JSON.parse(String(init?.body)).p_active ? 'premium' : 'free');
  throw new Error(`unexpected ${u}`);
});
const post = (body: unknown, authorization = 'Bearer mine') =>
  handler(new Request('https://fn.test', { method: 'POST', headers: { authorization }, body: JSON.stringify(body) }), env, net as unknown as typeof fetch);
const called = (part: string) => calls.filter((c) => c.url.includes(part));
const notice = (purchaseToken: string) => ({ message: { data: btoa(JSON.stringify({ subscriptionNotification: { purchaseToken } })) } });

beforeEach(async () => {
  calls = [];
  owner = ME;
  sub = {
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
    externalAccountIdentifiers: { obfuscatedExternalAccountId: await accountHash(ME) },
    lineItems: [{ productId: 'premium', expiryTime: FUTURE }],
  };
});

describe('play-billing', () => {
  it('makes the same account hash as the app (PlayBillingTest.kt)', async () => {
    expect(await accountHash(ME)).toBe('b4323eba0c78382eab4a9124ca121e0f12d09670a25de03fbcac8857f09e3dd5');
  });

  it('gives Premium for a paid purchase, and confirms it to Google only after saving it', async () => {
    const res = await post({ purchaseToken: 'tok' });
    expect([res.status, await res.json()]).toEqual([200, { tier: 'premium' }]);
    expect(JSON.parse(called('record_play_purchase')[0]!.body)).toMatchObject({ p_user: ME, p_active: true, p_expires: FUTURE });
    expect(calls.at(-1)!.url).toContain('/subscriptions/premium/tokens/tok:acknowledge');
  });

  it('refuses without a login, and never asks Google', async () => {
    expect((await post({ purchaseToken: 'tok' }, 'Bearer other')).status).toBe(401);
    expect(called('google')).toHaveLength(0);
  });

  it("refuses another account's purchase and another product", async () => {
    sub.externalAccountIdentifiers = { obfuscatedExternalAccountId: 'someone-else' };
    expect((await post({ purchaseToken: 'tok' })).status).toBe(403);
    sub.externalAccountIdentifiers = {};
    sub.lineItems = [{ productId: 'something', expiryTime: FUTURE }];
    expect((await post({ purchaseToken: 'tok' })).status).toBe(422);
    expect(called('record_play_purchase')).toHaveLength(0);
  });

  it('gives nothing for a payment that is still pending', async () => {
    sub = { ...sub, subscriptionState: 'SUBSCRIPTION_STATE_PENDING' };
    expect(await (await post({ purchaseToken: 'tok' })).json()).toEqual({ tier: 'pending' });
    expect(called('record_play_purchase')).toHaveLength(0);
    expect(called(':acknowledge')).toHaveLength(0);
  });

  it.each(['ON_HOLD', 'PAUSED', 'EXPIRED'])('ends the plan when Google says %s', async (state) => {
    sub = { ...sub, subscriptionState: `SUBSCRIPTION_STATE_${state}` };
    expect((await post(notice('tok'), '')).status).toBe(200);
    expect(JSON.parse(called('record_play_purchase')[0]!.body).p_active).toBe(false);
  });

  it('keeps a cancelled plan until its last paid day', async () => {
    sub = { ...sub, subscriptionState: 'SUBSCRIPTION_STATE_CANCELED' };
    expect(await (await post({ purchaseToken: 'tok' })).json()).toEqual({ tier: 'premium' });
  });

  it('ignores a notice about a purchase it does not know, and Google\'s test notice', async () => {
    owner = null;
    expect((await post(notice('forged'), '')).status).toBe(200);
    expect((await post({ message: { data: btoa(JSON.stringify({ testNotification: { version: '1.0' } })) } }, '')).status).toBe(200);
    expect(called('google')).toHaveLength(0);
  });

  it('asks for another try when saving fails, without confirming to Google', async () => {
    const real = net.getMockImplementation()!;
    const failing = (async (u: string, i?: RequestInit) => (String(u).endsWith('record_play_purchase') ? new Response('{}', { status: 503 }) : real(u, i))) as unknown as typeof fetch;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await handler(new Request('https://fn.test', { method: 'POST', headers: { authorization: 'Bearer mine' }, body: '{"purchaseToken":"tok"}' }), env, failing);
    expect(res.status).toBe(500);
    expect(called(':acknowledge')).toHaveLength(0);
  });
});
