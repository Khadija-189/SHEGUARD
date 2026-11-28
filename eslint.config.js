import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default tseslint.config(
  {
    ignores: ['dist', 'node_modules', '.data', 'coverage', 'db/migrations', '.kiro', 'test-results', 'playwright-report'],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'server/**/*.ts', 'api/**/*.ts', 'db/**/*.ts', 'scripts/**/*.{ts,mjs}', 'e2e/**/*.ts', '*.config.{ts,js}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'no-console': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // Off: existing files co-export small helpers/hooks with components. Only affects dev fast-refresh
      // (not correctness), and splitting files would be a mass rewrite.
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    // CLI entry points and the single server startup log legitimately write to the console.
    files: ['scripts/**', 'e2e/testServer.ts', 'playwright.config.ts', 'server/index.ts', 'db/migrate.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // Tests use supertest chains like `request(app)\n[method](path)` and loosely typed fixtures.
    files: ['**/*.test.{ts,tsx}'],
    rules: { 'no-unexpected-multiline': 'off', '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    // IndexedDB schema generics are intentionally untyped at the connection level (idb upgrade callback).
    files: ['src/store/db.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
);
