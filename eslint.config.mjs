// ESLint's rules for the whole repository (ADR Static analysis on every pull
// request), run by npm run lint (tools/ci/lint.mjs). Every rule is an error:
// what the code had when the rules came is recorded in
// eslint-suppressions.json, which only holds errors and may only shrink.

import js from '@eslint/js'
import hooks from 'eslint-plugin-react-hooks'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import ts from 'typescript-eslint'

const TESTS = ['**/*.test.*', '**/*.spec.*', '**/tests/**', 'apps/e2e/**']

export default defineConfig(
  {
    // What a build or a run writes, systems under test of the benchmark and
    // of fixtures, and the replays of Crucible findings, kept as they were.
    ignores: [
      '**/dist/**', '**/out/**', '**/release/**', '**/webview/**', 'reports/**', '**/playwright-report/**', '**/test-results/**', '**/blob-report/**',
      '**/fixtures/**', 'apps/bench/systems/**', 'apps/bench/reference/**', '.radical/crucible/**', '**/.crucible-*/**',
    ],
  },
  js.configs.recommended,
  ts.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': hooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      complexity: ['error', 15],
      // TypeScript finds undefined names, knowing the types of each place.
      'no-undef': 'off',
      // A name starting with _ says it is not used; a rest leaves keys out.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true, skipRegExps: true, skipComments: true }],
      // Control characters are matched on purpose where text is cleaned.
      'no-control-regex': 'off',
    },
  },
  {
    files: TESTS,
    rules: {
      complexity: 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      // Playwright's fixtures call use(), which is no hook.
      'react-hooks/rules-of-hooks': 'off',
    },
  },
)
