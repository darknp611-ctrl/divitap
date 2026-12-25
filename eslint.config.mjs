import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: [
      '.claude/**',
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/.expo/**',
      'apps/mobile/android/**',
      'apps/mobile/ios/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/mobile/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  {
    files: ['packages/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['react', 'react-native', 'expo*'],
        },
      ],
    },
  },
  {
    files: ['apps/mobile/App.tsx', 'apps/mobile/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
          message: 'Use design tokens from @divitap/ui instead of hardcoded hex colors.',
        },
        {
          selector: 'Property[key.name="fontSize"] > Literal[value=/^\\d+$/]',
          message: 'Use tokens.typography.sizes.* instead of magic fontSize literals.',
        },
      ],
    },
  },
  {
    files: ['apps/mobile/src/screens/**/*.{ts,tsx}', 'apps/mobile/src/components/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/data/supabaseClient', '**/data/localDb', '**/data/local/*', '**/data/syncRunner'],
              allowTypeImports: true,
              message: 'Screens and components reach data through ../data/repository (types may come from localDb).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
  {
    files: ['apps/mobile/metro.config.js', 'apps/mobile/app.config.js', 'apps/mobile/plugins/*.js'],
    languageOptions: {
      globals: {
        require: 'readonly',
        module: 'readonly',
        process: 'readonly',
        __dirname: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  }
);
