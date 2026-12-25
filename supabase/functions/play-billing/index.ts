// Google Play subscriptions. The app sends the purchase it got from Google; Google says whether it is real and paid;
// only then does the account get Premium. Google also posts here when a subscription renews, ends or is refunded.
// Deploy: `supabase functions deploy play-billing --no-verify-jwt` (Google's posts carry no Supabase login; the app's login is
// checked below). Secret: GOOGLE_SERVICE_ACCOUNT, the JSON key of a service account that Play Console lets read orders.
const PACKAGE = 'com.divitap.app';
const PRODUCT = 'premium';
const PLAY = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases`;
const PAID_STATES = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'];

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  GOOGLE_SERVICE_ACCOUNT: string;
}

interface Subscription {
  subscriptionState?: string;
  acknowledgementState?: string;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: { productId?: string; expiryTime?: string }[];
}

class Refused extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf8 = (text: string) => new TextEncoder().encode(text);

/** What the app gives Google as the buyer's account: a one-way hash, as Google asks. PlayBilling.kt makes the same one. */
export async function accountHash(userId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(userId)));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A server login at Google, made from the service account's key. */
async function googleToken(env: Env, get: typeof fetch): Promise<string> {
  const account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT) as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000);
  const part = (value: unknown) => base64Url(utf8(JSON.stringify(value)));
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 600,
  })}`;
  const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = base64Url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8(unsigned))));
  const res = await get('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  if (!res.ok) throw new Error(`Google login failed: ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

async function database(env: Env, get: typeof fetch, name: string, args: unknown): Promise<unknown> {
  const res = await get(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
      'content-profile': 'divitap',
    },
    body: JSON.stringify(args),
  });
  if (res.status === 401 || res.status === 403) {
    const code = ((await res.json().catch(() => ({}))) as { code?: string; message?: string }).message ?? '';
    if (code.includes('another account')) throw new Refused(403, 'other_account');
  }
  if (!res.ok) throw new Error(`${name} failed: ${res.status}`);
  return res.json();
}

/** Asks Google about the purchase, saves the answer, and tells Google it was delivered (without that it is refunded in 3 days). */
async function check(env: Env, get: typeof fetch, token: string, userId: string): Promise<string> {
  const headers = { authorization: `Bearer ${await googleToken(env, get)}`, 'content-type': 'application/json' };
  const res = await get(`${PLAY}/subscriptionsv2/tokens/${encodeURIComponent(token)}`, { headers });
  if (res.status === 400 || res.status === 404 || res.status === 410) throw new Refused(422, 'unknown_purchase');
  if (!res.ok) throw new Error(`Google Play failed: ${res.status}`);
  const sub = (await res.json()) as Subscription;

  const buyer = sub.externalAccountIdentifiers?.obfuscatedExternalAccountId;
  if (buyer && buyer !== (await accountHash(userId))) throw new Refused(403, 'other_account');
  const item = sub.lineItems?.find((i) => i.productId === PRODUCT);
  if (!item) throw new Refused(422, 'unknown_purchase');
  // Not paid yet (cash or slow card): nothing to give and nothing to confirm. The app asks again.
  if (sub.subscriptionState === 'SUBSCRIPTION_STATE_PENDING' || !item.expiryTime) return 'pending';

  const active = PAID_STATES.includes(sub.subscriptionState ?? '') && Date.parse(item.expiryTime) > Date.now();
  const tier = await database(env, get, 'record_play_purchase', {
    p_token: token,
    p_user: userId,
    p_product: PRODUCT,
    p_active: active,
    p_expires: item.expiryTime,
  });
  if (active && sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') {
    const ack = await get(`${PLAY}/subscriptions/${PRODUCT}/tokens/${encodeURIComponent(token)}:acknowledge`, { method: 'POST', headers, body: '{}' });
    if (!ack.ok) throw new Error(`Google Play did not take the confirmation: ${ack.status}`);
  }
  return String(tier);
}

export async function handler(req: Request, env: Env, get: typeof fetch = fetch): Promise<Response> {
  try {
    if (req.method !== 'POST') throw new Refused(405, 'post_only');
    const body = (await req.json().catch(() => null)) as { purchaseToken?: unknown; message?: { data?: unknown } } | null;

    if (typeof body?.message?.data === 'string') {
      // Google's post is only a hint: it is acted on for a purchase we already know, by asking Google itself. A forged
      // one can therefore change nothing.
      let token: unknown;
      try {
        token = (JSON.parse(atob(body.message.data)) as { subscriptionNotification?: { purchaseToken?: unknown } }).subscriptionNotification?.purchaseToken;
      } catch {
        throw new Refused(400, 'bad_request');
      }
      const owner = typeof token === 'string' ? await database(env, get, 'play_purchase_owner', { p_token: token }) : null;
      if (typeof token === 'string' && typeof owner === 'string') await check(env, get, token, owner);
      return json(200, { ok: true });
    }

    const token = body?.purchaseToken;
    if (typeof token !== 'string' || token.length < 1 || token.length > 2000) throw new Refused(400, 'bad_request');
    const who = await get(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, authorization: req.headers.get('authorization') ?? '' },
    });
    if (!who.ok) throw new Refused(401, 'sign_in');
    return json(200, { tier: await check(env, get, token, ((await who.json()) as { id: string }).id) });
  } catch (err) {
    if (err instanceof Refused) return json(err.status, { error: err.message });
    // Only the step and its status: never the purchase, the account or a key.
    console.error(err instanceof Error ? err.message : 'unknown error');
    return json(500, { error: 'try_again' });
  }
}

// Deno exists only in the Supabase runtime; the guard lets Node (vitest) import this file.
const deno = (globalThis as { Deno?: { serve(h: (req: Request) => Promise<Response>): void; env: { toObject(): Record<string, string> } } }).Deno;
deno?.serve((req) => handler(req, deno.env.toObject() as unknown as Env));
