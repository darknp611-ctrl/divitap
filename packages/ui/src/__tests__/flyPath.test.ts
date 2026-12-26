import { describe, expect, it } from 'vitest';
import { flyPath, tabCenterX } from '../theme/flyPath';

describe('flyPath', () => {
  it('moves the middle of the card onto the target', () => {
    expect(flyPath({ x: 20, y: 300, width: 300, height: 180 }, { x: 200, y: 800 })).toEqual({ dx: 30, dy: 410 });
  });
});

describe('tabCenterX', () => {
  it('finds each tab in a bar with margins, padding and gaps', () => {
    // 400 wide, 12 margin, 6 padding, 4 gap: five tabs of 69.6
    const mid = [0, 1, 2, 3, 4].map((i) => tabCenterX(i, 400, { count: 5, margin: 12, pad: 6, gap: 4 }));
    expect(mid[2]).toBeCloseTo(200);
    expect(mid[1]).toBeCloseTo(126.4);
    expect(mid[0] + mid[4]).toBeCloseTo(400);
  });
  it('mirrors in right-to-left languages', () => {
    const o = { count: 5, margin: 12, pad: 6, gap: 4 };
    expect(tabCenterX(1, 400, { ...o, rtl: true })).toBeCloseTo(tabCenterX(3, 400, o));
  });
});
