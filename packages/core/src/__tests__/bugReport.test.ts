import { describe, expect, it } from 'vitest';
import { buildReportPacket, makeErrorId, scrubText } from '../bugReport';

describe('bug report', () => {
  it('scrubs emails, amounts, ids and numbers but keeps words', () => {
    const s = scrubText('Walmart $12.50 paid by a@b.co id 3f2504e0-4f89-41d3-9a0c-0305e82c3301 card 4242');
    expect(s).toBe('Walmart [amount] paid by [email] id [id] card #');
    expect(s).not.toMatch(/12|4242|a@b/);
  });
  it('scrubs plus-addressed emails and stays fast on long runs of plus signs', () => {
    expect(scrubText('mail x+y@example.co.uk now')).toBe('mail [email] now');
    const start = Date.now();
    scrubText('+'.repeat(50000), 50000);
    expect(Date.now() - start).toBeLessThan(500);
  });
  it('removes short amounts the old redactor missed', () => {
    expect(scrubText('total 9.99 CAD')).not.toMatch(/9/);
  });
  it('makes a dated error id', () => {
    expect(makeErrorId(new Date('2026-12-20T10:00:00Z'), () => 0)).toBe('ERR-2026-12-20-AAAA');
    expect(makeErrorId(new Date('2026-01-05T00:00:00Z'))).toMatch(/^ERR-2026-01-05-[A-Z2-9]{4}$/);
  });
  it('packet keeps only the last 5 log lines, all scrubbed', () => {
    const packet = buildReportPacket({
      errorId: 'ERR-2026-12-20-AAAA', appVersion: '0.1.0', build: '7', deviceModel: 'SM-X400', osVersion: 'Android 16',
      logLines: ['alpha', 'bravo', 'charlie $5.00', 'delta', 'echo', 'foxtrot x@y.com'], note: 'broke at 12:30',
    });
    expect(packet).toContain('Error ID: ERR-2026-12-20-AAAA');
    expect(packet).not.toContain('alpha');
    expect(packet).toContain('bravo');
    expect(packet).toContain('foxtrot [email]');
    expect(packet).not.toMatch(/\$5|x@y|12:30/);
  });
});
