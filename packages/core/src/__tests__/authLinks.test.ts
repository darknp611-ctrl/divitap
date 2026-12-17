import { describe, expect, it } from 'vitest';
import { authErrorKey, checkPassword, parseAuthUrl } from '../authLinks';

describe('auth links', () => {
  it('reads reset and confirmation codes', () => {
    expect(parseAuthUrl('divitap://reset-password?code=abc')).toEqual({ kind: 'code', flow: 'reset', code: 'abc' });
    expect(parseAuthUrl('divitap://auth-callback?code=xyz')).toEqual({ kind: 'code', flow: 'confirm', code: 'xyz' });
  });

  it('reads an expired link from the query or the fragment', () => {
    expect(parseAuthUrl('divitap://reset-password?error=access_denied&error_code=otp_expired')).toEqual({
      kind: 'error',
      reason: 'otp_expired',
    });
    expect(parseAuthUrl('divitap://reset-password#error=access_denied&error_code=otp_expired')).toEqual({
      kind: 'error',
      reason: 'otp_expired',
    });
    // An old link with fragment tokens and no code cannot be finished with PKCE.
    expect(parseAuthUrl('divitap://reset-password#access_token=t&type=recovery')?.kind).toBe('error');
  });

  it('ignores capture links and junk', () => {
    expect(parseAuthUrl('divitap://capture/123')).toBeNull();
    expect(parseAuthUrl('divitap://join/ABCD')).toBeNull();
    expect(parseAuthUrl('https://example.com/reset-password?code=1')).toBeNull();
    expect(parseAuthUrl(null)).toBeNull();
  });
});

describe('auth error text', () => {
  it('maps each known code and network failures', () => {
    expect(authErrorKey({ code: 'invalid_credentials' })).toBe('authErrorInvalidCredentials');
    expect(authErrorKey({ code: 'over_email_send_rate_limit' })).toBe('authErrorRateLimit');
    expect(authErrorKey({ name: 'AuthRetryableFetchError', status: 0 })).toBe('authErrorNetwork');
    expect(authErrorKey({ name: 'AuthRetryableFetchError', status: 500, message: '535 Authentication failed' })).toBe('authErrorGeneric');
    expect(authErrorKey({ code: 'weak_password' })).toBe('authErrorWeakPassword');
    expect(authErrorKey({ code: 'otp_expired' })).toBe('authErrorLinkExpired');
    expect(authErrorKey({ name: 'AuthRetryableFetchError', message: 'Network request failed' })).toBe('authErrorNetwork');
    expect(authErrorKey(new TypeError('Network request failed'))).toBe('authErrorNetwork');
    expect(authErrorKey({ code: 'something_new', message: 'Raw server text' })).toBe('authErrorGeneric');
  });
});

describe('password rule', () => {
  it('needs 8 characters and a digit or symbol', () => {
    expect(checkPassword('short1').ok).toBe(false);
    expect(checkPassword('longenough').ok).toBe(false);
    expect(checkPassword('longenough1').ok).toBe(true);
  });
});
