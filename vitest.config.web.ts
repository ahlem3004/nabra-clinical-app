/**
 * P2h frontend test config — pure-logic specs only (API layer, session
 * derivation, 401 handling). Deliberately a PLAIN OBJECT (no `vitest/config`
 * import): it runs with the backend's vitest binary while sitting at the repo
 * root, where the `vitest` package is not installed. No new dependencies.
 *
 *   backend/node_modules/.bin/vitest run --config vitest.config.web.ts
 */
export default {
  test: {
    environment: 'node',
    include: ['src/web/**/*.spec.ts'],
    globals: false,
  },
};
