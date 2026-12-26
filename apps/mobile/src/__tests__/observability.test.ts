import { describe, expect, it, vi } from 'vitest';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;
const { redact, reportError, setErrorSink, getLastErrorId, getRecentLogs, recordLog } = await import('../observability');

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

  it('assigns an error id and keeps a short log without the message text', () => {
    reportError(new Error('paid 12.50 to a@b.co'), 'unit');
    expect(getLastErrorId()).toMatch(/^ERR-\d{4}-\d{2}-\d{2}-[A-Z2-9]{4}$/);
    expect(getRecentLogs().join(' ')).toContain('unit: Error');
    expect(getRecentLogs().join(' ')).not.toMatch(/12\.50|a@b/);
    for (let i = 0; i < 30; i++) recordLog('x' + i);
    expect(getRecentLogs().length).toBe(20);
  });
});
