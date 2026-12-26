import { describe, expect, it } from 'vitest';
import { inviteLink } from '../../utils/inviteLink';
import { LOCALES, t } from '../index';

describe('shared invitation', () => {
  it('has a web address with the code after #, which is never sent to the web server', () => {
    expect(inviteLink('0123ABCDEFGHJKMN')).toMatch(/^https:\/\/[^#]+\/#0123ABCDEFGHJKMN$/);
  });

  it('carries the link and the code in every language; chat apps do not make divitap:// clickable', () => {
    for (const { code: locale } of LOCALES) {
      const text = t(locale, 'inviteShareMessage');
      expect(text, locale).toContain(' {link} ');
      expect(text, locale).toContain('{code}');
      expect(text, locale).not.toContain('divitap://');
    }
  });
});
