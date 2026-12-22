import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // Other git worktrees live under .claude/; without this every test there runs a second time.
  test: { exclude: [...configDefaults.exclude, '.claude/**'] },
});
