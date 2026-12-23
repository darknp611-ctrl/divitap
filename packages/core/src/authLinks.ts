/** A password-reset or email-confirmation link opened in the app (Design 4). */
export type AuthLink =
  | { readonly kind: 'code'; readonly flow: 'reset' | 'confirm'; readonly code: string }
  /** The first of the two confirmations of an email change. */
  | { readonly kind: 'halfway' }
  | { readonly kind: 'error'; readonly reason: string };

const FLOWS: Record<string, 'reset' | 'confirm'> = {
  'reset-password': 'reset',
  'auth-callback': 'confirm',
};

/**
 * Reads divitap://reset-password and divitap://auth-callback links. Supabase reports an expired or used
 * link as error / error_code in the query or the fragment, without a code. Anything else is null.
 */
export function parseAuthUrl(url: string | null | undefined): AuthLink | null {
  const m = /^divitap:\/\/([a-z-]+)\/?([?#].*)?$/i.exec(url ?? '');
  const flow = m ? FLOWS[m[1].toLowerCase()] : undefined;
  if (!m || !flow) return null;
  const params = new URLSearchParams((m[2] ?? '').replace(/^[?#]/, '').replace('#', '&'));
  const error = params.get('error_code') ?? params.get('error');
  if (error) return { kind: 'error', reason: error };
  const code = params.get('code');
  if (!code && params.get('message')) return { kind: 'halfway' };
  return code ? { kind: 'code', flow, code } : { kind: 'error', reason: 'missing_code' };
}

export type AuthErrorKey =
  | 'authErrorNetwork'
  | 'authErrorInvalidCredentials'
  | 'authErrorRateLimit'
  | 'authErrorWeakPassword'
  | 'authErrorLinkExpired'
  | 'authErrorEmailTaken'
  | 'authErrorSamePassword'
  | 'authValidationEmail'
  | 'authErrorGeneric';

/** Maps a Supabase auth error to a translated message key; raw messages are never shown. */
export function authErrorKey(err: unknown): AuthErrorKey {
  const e = (err ?? {}) as { code?: unknown; name?: unknown; message?: unknown; status?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  const message = typeof e.message === 'string' ? e.message : '';
  if (code === 'invalid_credentials') return 'authErrorInvalidCredentials';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'authErrorRateLimit';
  if (code === 'email_exists' || code === 'user_already_exists') return 'authErrorEmailTaken';
  if (code === 'same_password') return 'authErrorSamePassword';
  if (code === 'email_address_invalid') return 'authValidationEmail';
  if (code === 'weak_password') return 'authErrorWeakPassword';
  if (code === 'otp_expired' || code === 'flow_state_expired' || code === 'flow_state_not_found') return 'authErrorLinkExpired';
  // supabase-js also reports server 5xx replies (e.g. the email sender refused) as AuthRetryableFetchError.
  const status = typeof e.status === 'number' ? e.status : 0;
  if (status >= 500) return 'authErrorGeneric';
  if (e.name === 'AuthRetryableFetchError' || /network request failed|failed to fetch/i.test(message)) return 'authErrorNetwork';
  return 'authErrorGeneric';
}

/** The app's password rule (stricter than the server's 6): 8+ characters with a digit or symbol. */
export function checkPassword(password: string): { meetsLength: boolean; meetsComplexity: boolean; ok: boolean } {
  const meetsLength = password.length >= 8;
  const meetsComplexity = /[\d\W_]/.test(password);
  return { meetsLength, meetsComplexity, ok: meetsLength && meetsComplexity };
}
