// Keep-alive / uptime probe. No database access, no secrets: it only proves the Edge Functions runtime answers.
// Draft: not deployed. Deploy later with `supabase functions deploy health --no-verify-jwt` (review first).
export function handler(_req: Request): Response {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

// Deno.serve exists only in the Supabase runtime; the guard lets Node (vitest) import this file.
const deno = (globalThis as { Deno?: { serve(h: (r: Request) => Response): void } }).Deno;
deno?.serve(handler);
