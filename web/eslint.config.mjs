import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import { fileURLToPath } from 'node:url'

const basePath = fileURLToPath(new URL('.', import.meta.url))

// Workspace (Operator Dashboard) reads the `public` schema through lib/operator/supabase;
// the rest of the app reads `archive` through lib/supabase. Both export createBrowserClient /
// createServerClient, so an auto-import can silently pick the wrong one ("table not found" at
// runtime). import/no-restricted-paths resolves the real file, so relative paths are caught too.
const WORKSPACE = ['app/\\(workspace\\)/**', 'app/api/operator/**', 'components/operator/**', 'lib/operator/**', 'types/operator.ts']
const noClient = (from, message) => ({
  'import/no-restricted-paths': ['error', { basePath, zones: [{ target: './**', from, message }] }],
})

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Written for the pages/ router; in this App Router + host-rewrite setup it
      // flags deliberate plain <a> navigations (full reloads across tenant/admin
      // hosts, error-page recovery). Not a bug class here.
      '@next/next/no-html-link-for-pages': 'off',

      // React Compiler advisories. This app does NOT use the React Compiler, so
      // these patterns (setState on mount for window-dependent values, the
      // "latest value in a ref" pattern, Date.now() in an upload path) are valid
      // React today. Kept visible as warnings to burn down over time — NOT
      // build-blocking. Hook-correctness rules (rules-of-hooks,
      // static-components) stay errors.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    files: WORKSPACE,
    rules: noClient('./lib/supabase', 'Workspace uses lib/operator/supabase (public schema); lib/supabase is pinned to archive.'),
  },
  {
    files: ['**/*.{ts,tsx,js,jsx,mjs}'],
    ignores: WORKSPACE,
    rules: noClient('./lib/operator/supabase', 'Only Workspace code may use lib/operator/supabase (public schema); use lib/supabase here.'),
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'public/**']),
])
