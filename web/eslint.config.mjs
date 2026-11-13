import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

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
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'public/**']),
])
