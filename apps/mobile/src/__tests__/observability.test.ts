import { describe, expect, it, vi } from 'vitest';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;
const { redact, reportError, setErrorSink } = await import('../observability');

describe('observability', () => {
  it('redacts emails and numbers', () => {
    expect(redact('fail for a.b@x.com paid 1,250.00')).toBe('fail for [email] paid [number]');
  });

  it('passes a redacted report to the sink and survives a throwing sink', () => {
    const sink = vi.fn();
    setErrorSink(sink);
    reportError(new Error('bad a@b.co'), 'test');
    expect(sink).toHaveBeenCalledWith(expect.objectContaining({ message: 'bad [email]', context: 'test' }));
    setErrorSink(() => {
      throw new Error('sink down');
    });
    expect(() => reportError('x', 'test')).not.toThrow();
    setErrorSink(null);
  });
});
