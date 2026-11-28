/**
 * Pre-auth render regression specs (blank-page fix, recovery mission).
 *
 * Bug: in API mode the auth-gate screens (SessionSplash, LoginScreen,
 * ClinicSelectScreen, NoClinicAccessScreen) rendered OUTSIDE the clinical
 * store provider while their shared components (Icon, useTranslation,
 * BrandMark) call useDemoClinicalStore() — which throws outside a provider.
 * With no error boundary the whole tree unmounted: a BLANK PAGE on every
 * API-mode start. This is what the production (Vercel) build hit once builds
 * default to API mode.
 *
 * These specs render the REAL provider chain with react-dom/server
 * (renderToString — pure node, no DOM runner, R13 unchanged, no new
 * dependencies) and prove the pre-auth screens render WITHOUT that exception,
 * plus a negative control proving the hook still fails loudly outside a
 * provider (so the fix cannot silently regress into hidden fallbacks).
 */
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { AuthProvider } from './state/AuthStore';
import { ApiClinicalStoreProvider } from './state/ApiClinicalStore';
import { AuthGate } from './App';
import { LoginScreen } from './screens/LoginScreen';
import { SessionSplash } from './screens/SessionGateScreens';

function chain(children: ReturnType<typeof createElement>) {
  return createElement(
    AuthProvider,
    null,
    createElement(ApiClinicalStoreProvider, null, children),
  );
}

describe('API-mode pre-auth rendering (blank-page regression)', () => {
  it('the session-restore splash (first frame of API mode) renders without the provider exception', () => {
    // In server rendering effects never run: AuthProvider keeps status
    // 'loading' and AuthGate renders SessionSplash — the exact first frame
    // that used to throw "useDemoClinicalStore must be used within
    // DemoClinicalStoreProvider" and blank the page.
    const html = renderToString(
      chain(createElement(AuthGate, null, createElement('div', null, 'authed-shell'))),
    );
    expect(html).toContain('استعادة الجلسة');
  });

  it('LoginScreen renders inside the hoisted provider chain (Icon + useTranslation + BrandMark resolve)', () => {
    const html = renderToString(chain(createElement(LoginScreen)));
    expect(html).toContain('تسجيل الدخول');
    expect(html).toContain('البريد الإلكتروني');
  });

  it('negative control: outside a provider the store hook still fails loudly (no silent fallback)', () => {
    expect(() =>
      renderToString(createElement(LoginScreen)),
    ).toThrow(/must be used within DemoClinicalStoreProvider/);
  });
});
