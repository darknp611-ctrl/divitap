import { describe, expect, it } from 'vitest';
import { authErrorKey, parseAuthUrl } from '../authLinks';
import { cleanDisplayName, hasPasswordLogin, nextAvatarPath, nameFromAccount } from '../account';

describe('account rules', () => {
  it('prefers the name chosen in the app: Google resets full_name at every sign-in', () => {
    expect(nameFromAccount({ divitap_name: ' Avery ', full_name: 'A. Lee' }, 'a@example.com')).toBe('Avery');
    expect(nameFromAccount({ full_name: 'A. Lee' }, 'a@example.com')).toBe('A. Lee');
    expect(nameFromAccount({ name: 'Lee' }, 'a@example.com')).toBe('Lee');
    expect(nameFromAccount({ full_name: '  ' }, 'avery@example.com')).toBe('avery');
    expect(nameFromAccount(undefined, undefined)).toBeNull();
  });
  it('accepts the names the server accepts', () => {
    expect(cleanDisplayName('  Avery ')).toBe('Avery');
    for (const bad of ['', '   ', 'x'.repeat(81), 'see www.evil.test', 'HTTPS://evil.test']) expect(cleanDisplayName(bad)).toBeNull();
  });
  it('knows whether the account has a password here', () => {
    expect(hasPasswordLogin({ app_metadata: { provider: 'google', providers: ['google'] } })).toBe(false);
    expect(hasPasswordLogin({ app_metadata: { provider: 'google', providers: ['google', 'email'] } })).toBe(true);
    expect(hasPasswordLogin({ app_metadata: { provider: 'email' } })).toBe(true);
    expect(hasPasswordLogin({})).toBe(false);
  });
  it('gives each new picture the next of ten names, so an old copy is never shown as the new one', () => {
    expect(nextAvatarPath('u', null)).toBe('u/a0.jpg');
    expect(nextAvatarPath('u', 'preset:3')).toBe('u/a0.jpg');
    expect(nextAvatarPath('u', 'u/a0.jpg')).toBe('u/a1.jpg');
    expect(nextAvatarPath('u', 'u/a9.jpg')).toBe('u/a0.jpg');
  });
});

describe('email change links', () => {
  it('reads the first of two confirmations as progress, not as an expired link', () => {
    const link = 'divitap://auth-callback#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email';
    expect(parseAuthUrl(link)).toEqual({ kind: 'halfway' });
    expect(parseAuthUrl('divitap://auth-callback')).toEqual({ kind: 'error', reason: 'missing_code' });
    expect(parseAuthUrl('divitap://auth-callback#error_code=otp_expired&message=x')).toEqual({ kind: 'error', reason: 'otp_expired' });
  });
  it('names the errors of an email or password change', () => {
    expect(authErrorKey({ code: 'email_exists' })).toBe('authErrorEmailTaken');
    expect(authErrorKey({ code: 'same_password' })).toBe('authErrorSamePassword');
    expect(authErrorKey({ code: 'email_address_invalid' })).toBe('authValidationEmail');
  });
});
