import { describe, expect, it } from 'vitest';
import { localDay } from '../day';

describe('localDay', () => {
  it("is the day on the phone's calendar, not the one in London", () => {
    const evening = Date.UTC(2026, 11, 25, 1, 30); // 20:30 on the 24th in Toronto
    expect(localDay(evening, 300)).toBe('2026-12-24');
    expect(localDay(evening, 0)).toBe('2026-12-25');
    expect(localDay(Date.UTC(2026, 11, 31, 20), -330)).toBe('2027-01-01'); // 01:30 in India
  });
});
