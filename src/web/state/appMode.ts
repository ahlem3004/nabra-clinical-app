/**
 * Central application-mode resolution (experimental-data-elimination mission).
 *
 * Historically every screen re-derived the mode from
 * `import.meta.env?.VITE_USE_API === 'true'` — and the ABSENCE of the flag
 * silently selected the DEMO store, so a production build deployed without
 * `VITE_USE_API=true` served fake demo patients as if they were real records.
 *
 * New rules (documented in docs/empty-clinic-baseline.md):
 *  1. `VITE_USE_API=true`  → API mode always (explicit wins).
 *  2. Demo mode requires an explicit opt-in: a dev server
 *     (`MODE === 'development'`) or `VITE_ENABLE_DEMO=true` in the build.
 *  3. Anything else (a production build without flags) → API mode: the app
 *     talks to the real backend and shows honest connection/auth errors —
 *     never demo data.
 *
 * Demo data cannot leak into API mode: the providers are mutually exclusive
 * in App.tsx and `ApiClinicalStore` contains no import of any demo fixture.
 */
export type AppMode = 'api' | 'demo';

export interface AppModeEnv {
  VITE_USE_API?: string;
  VITE_ENABLE_DEMO?: string;
  MODE?: string;
}

export function resolveAppMode(env: AppModeEnv | undefined | null): AppMode {
  if (env?.VITE_USE_API === 'true') return 'api';
  const devServer = env?.MODE === 'development';
  const explicitDemo = env?.VITE_ENABLE_DEMO === 'true';
  return devServer || explicitDemo ? 'demo' : 'api';
}

/** Resolved once per bundle; all screens read this single value. */
export const APP_MODE: AppMode = resolveAppMode({
  VITE_USE_API: import.meta.env?.VITE_USE_API,
  VITE_ENABLE_DEMO: import.meta.env?.VITE_ENABLE_DEMO,
  MODE: import.meta.env?.MODE,
});

export const IS_API_MODE = APP_MODE === 'api';
