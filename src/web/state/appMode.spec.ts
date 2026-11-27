/**
 * Specs for central application-mode resolution (experimental-data
 * elimination mission). Pure node tests — no DOM runner (R13).
 *
 * Mission guarantee proven here: a PRODUCTION build without explicit flags
 * resolves to API mode (honest connection/auth errors) — demo data can never
 * activate silently. Demo requires an explicit opt-in (dev server or
 * VITE_ENABLE_DEMO=true), and VITE_USE_API=true always wins.
 */
import { describe, expect, it } from 'vitest';
import { resolveAppMode } from './appMode';

describe('resolveAppMode (demo cannot activate silently)', () => {
  it('production build with NO flags → API mode (the previous default was demo!)', () => {
    expect(resolveAppMode({})).toBe('api');
    expect(resolveAppMode(undefined)).toBe('api');
    expect(resolveAppMode({ MODE: 'production' })).toBe('api');
  });

  it('VITE_USE_API=true always wins → API mode', () => {
    expect(resolveAppMode({ VITE_USE_API: 'true' })).toBe('api');
    expect(resolveAppMode({ VITE_USE_API: 'true', VITE_ENABLE_DEMO: 'true', MODE: 'development' })).toBe('api');
  });

  it('dev server without flags → demo mode (preserves the legacy developer experience)', () => {
    expect(resolveAppMode({ MODE: 'development' })).toBe('demo');
    expect(resolveAppMode({ MODE: 'development', VITE_USE_API: 'false' })).toBe('demo');
  });

  it('production build with explicit VITE_ENABLE_DEMO=true → demo (documented opt-in)', () => {
    expect(resolveAppMode({ MODE: 'production', VITE_ENABLE_DEMO: 'true' })).toBe('demo');
  });

  it('any other flag value never enables demo in a production build', () => {
    expect(resolveAppMode({ MODE: 'production', VITE_ENABLE_DEMO: '1' })).toBe('api');
    expect(resolveAppMode({ MODE: 'production', VITE_USE_API: 'TRUE' })).toBe('api');
    expect(resolveAppMode({ MODE: 'test' })).toBe('api');
  });
});
