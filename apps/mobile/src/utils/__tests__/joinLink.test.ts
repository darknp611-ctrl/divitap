import { describe, expect, it } from 'vitest';
import { joinCodeFrom } from '../joinLink';

describe('join link', () => {
  it('reads the code, with or without the tap number the invite page adds', () => {
    expect(joinCodeFrom('divitap://join/ABC-123')).toBe('ABC-123');
    expect(joinCodeFrom('divitap://join/ABC123?t=17')).toBe('ABC123');
    expect(joinCodeFrom('divitap://inbox?captureId=1')).toBeNull();
    expect(joinCodeFrom(null)).toBeNull();
  });
});
