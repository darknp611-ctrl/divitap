import { describe, expect, it, vi, beforeEach } from 'vitest';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const init = vi.fn();
const captureException = vi.fn();
vi.mock('@sentry/react-native', () => ({ init, captureException }));

describe('installSentry', () => {
  beforeEach(() => {
    vi.resetModules();
    init.mockClear();
    captureException.mockClear();
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  });

  it('is a no-op with no DSN configured', async () => {
    const { installSentry } = await import('../sentry');
    installSentry();
    expect(init).not.toHaveBeenCalled();
  });

  it('initializes Sentry and forwards reports through the sink when a DSN is set', async () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://example@o0.ingest.sentry.io/1';
    const { installSentry } = await import('../sentry');
    const { reportError } = await import('../observability');
    installSentry();
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ sendDefaultPii: false }));
    reportError(new Error('fail a@b.co'), 'unit');
    expect(captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'fail [email]' }),
      expect.objectContaining({ tags: { context: 'unit' } })
    );
  });
});
