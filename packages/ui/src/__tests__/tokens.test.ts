import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import designTokensJson from '../../../../design/tokens.json';
import { tokens } from '../theme/tokens';

describe('design tokens', () => {
  it('generated tokens.ts stays in sync with design/tokens.json', () => {
    expect(tokens).toEqual(designTokensJson);
  });

  it('forbids hardcoded hex colors and magic fontSize literals in apps/mobile screens', () => {
    const mobileRoot = path.resolve(__dirname, '../../../../apps/mobile');
    const filesToCheck: string[] = [path.join(mobileRoot, 'App.tsx')];
    const screensDir = path.join(mobileRoot, 'src', 'screens');
    if (fs.existsSync(screensDir)) {
      for (const entry of fs.readdirSync(screensDir)) {
        if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
          filesToCheck.push(path.join(screensDir, entry));
        }
      }
    }

    const hexRegex = /['"]#[0-9a-fA-F]{3,8}['"]/g;
    const magicFontSizeRegex = /fontSize\s*:\s*\d+/g;

    for (const file of filesToCheck) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content.match(hexRegex) ?? [], `${file} has hardcoded hex colors`).toEqual([]);
      expect(
        content.match(magicFontSizeRegex) ?? [],
        `${file} has magic fontSize literals`
      ).toEqual([]);
    }
  });

  it('forbids service-role keys in apps/mobile source files', () => {
    const mobile = path.resolve(__dirname, '../../../../apps/mobile');
    const files = fs
      .readdirSync(path.join(mobile, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => path.join(mobile, 'src', f));
    expect(files.length).toBeGreaterThan(50);
    for (const file of [path.join(mobile, 'App.tsx'), ...files]) {
      expect(fs.readFileSync(file, 'utf8'), file).not.toMatch(/SERVICE_ROLE|sb_secret/i);
    }
  });
});
