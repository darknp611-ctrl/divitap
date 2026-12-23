import { describe, expect, it } from 'vitest';
import { backdropPose, glassMode, shouldAnimateBackdrop } from '../theme/visualMode';
import { tokens } from '../theme/tokens';

const modern = { platform: 'android', apiLevel: 35, lowPower: false, reduceTransparency: false };

describe('glassMode', () => {
  it('blurs on a current phone and on iOS', () => {
    expect(glassMode(modern)).toBe('blur');
    expect(glassMode({ ...modern, platform: 'ios', apiLevel: 0 })).toBe('blur');
  });
  it.each([
    ['Android 11 and older, where blur is slow', { apiLevel: 30 }],
    ['battery saver', { lowPower: true }],
    ['the reduce transparency setting', { reduceTransparency: true }],
    ['a platform without native blur', { platform: 'web' }],
  ])('uses the solid surface for %s', (_name, change) => {
    expect(glassMode({ ...modern, ...change })).toBe('solid');
  });
});

describe('live background', () => {
  const on = { reduceMotion: false, lowPower: false, appActive: true };
  it('moves only when motion is allowed, power is normal and the app is in front', () => {
    expect(shouldAnimateBackdrop(on)).toBe(true);
    expect(shouldAnimateBackdrop({ ...on, reduceMotion: true })).toBe(false);
    expect(shouldAnimateBackdrop({ ...on, lowPower: true })).toBe(false);
    expect(shouldAnimateBackdrop({ ...on, appActive: false })).toBe(false);
  });
  it('drifts smoothly inside its range: no jump between two frames', () => {
    let prev = backdropPose(0);
    const step = 1000 / tokens.motion.backdropFps;
    for (let ms = step; ms < 60_000; ms += step) {
      const next = backdropPose(ms);
      for (const k of ['ax', 'ay', 'bx', 'by'] as const) {
        expect(Math.abs(next[k])).toBeLessThanOrEqual(1);
        expect(Math.abs(next[k] - prev[k])).toBeLessThan(0.05);
      }
      prev = next;
    }
  });
});
