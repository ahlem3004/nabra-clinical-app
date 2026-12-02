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
import { AuthGate, preAuthScreenFor } from './App';
import { LoginScreen } from './screens/LoginScreen';
import { SessionSplash } from './screens/SessionGateScreens';
import { BootstrapOwnerScreen } from './screens/BootstrapOwnerScreen';
import { OwnerRegisterScreen } from './screens/OwnerRegisterScreen';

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

  it('LoginScreen offers "Create Owner Account" (public self-registration, any time)', () => {
    const html = renderToString(chain(createElement(LoginScreen)));
    expect(html).toContain('إنشاء حساب مالك عيادة جديد');
  });

  it('OwnerRegisterScreen renders the full registration form inside the provider chain', () => {
    const html = renderToString(chain(createElement(OwnerRegisterScreen, { onSwitchToLogin: () => undefined })));
    // All five required fields, RTL, submit + back-to-login controls:
    expect(html).toContain('اسم العيادة');
    expect(html).toContain('الاسم الشخصي');
    expect(html).toContain('الاسم العائلي');
    expect(html).toContain('البريد الإلكتروني');
    expect(html).toContain('كلمة المرور');
    expect(html).toContain('إنشاء الحساب والدخول');
    expect(html).toContain('لديك حساب بالفعل؟ تسجيل الدخول');
    expect(html).toContain('dir="rtl"');
    // No bootstrap token field — this is NOT the operator bootstrap flow:
    expect(html).not.toContain('BOOTSTRAP_TOKEN');
  });

  it('negative control: outside a provider the store hook still fails loudly (no silent fallback)', () => {
    expect(() =>
      renderToString(createElement(LoginScreen)),
    ).toThrow(/must be used within DemoClinicalStoreProvider/);
  });
});

describe('preAuthScreenFor (pure gate decision, all branches)', () => {
  const sessionWithMemberships = { memberships: [{}] };
  it('loading state renders the splash (no dashboard flash before the session check)', () => {
    expect(preAuthScreenFor('loading', null, null, false)).toBe('splash');
    expect(preAuthScreenFor('loading', sessionWithMemberships, true, false)).toBe('splash');
  });

  it('unauthenticated users get the LOGIN screen (never protected pages)', () => {
    expect(preAuthScreenFor('anonymous', null, null, false)).toBe('login');
  });

  it('initial owner setup renders ONLY when the backend reports bootstrap still open', () => {
    expect(preAuthScreenFor('anonymous', null, null, true)).toBe('bootstrap');
    // After bootstrap (or a failed status probe) the normal login returns:
    expect(preAuthScreenFor('anonymous', null, null, false)).toBe('login');
  });

  it('authenticated states: no memberships → no-clinic; unusable context → clinic select; else app', () => {
    expect(preAuthScreenFor('authenticated', null, null, false)).toBe('splash');
    expect(preAuthScreenFor('authenticated', { memberships: [] }, null, false)).toBe('no-clinic');
    expect(preAuthScreenFor('authenticated', sessionWithMemberships, false, false)).toBe('clinic-select');
    expect(preAuthScreenFor('authenticated', sessionWithMemberships, true, false)).toBe('app');
    // Faithful to the legacy gate: an UNKNOWN context (null) renders the app
    // (in practice loadSession always resolves true/false before
    // 'authenticated', so this is a transient-only branch).
    expect(preAuthScreenFor('authenticated', sessionWithMemberships, null, false)).toBe('app');
  });
});

describe('BootstrapOwnerScreen render (initial owner setup UI)', () => {
  it('renders the one-shot setup form with the bootstrap-token field inside the provider chain', () => {
    const html = renderToString(chain(createElement(BootstrapOwnerScreen)));
    expect(html).toContain('التهيئة الأولى للعيادة');
    expect(html).toContain('رمز التهيئة');
    expect(html).toContain('اسم العيادة');
    expect(html).toContain('إنشاء حساب المالك');
    // The token input is a secret field by default:
    expect(html).toContain('type="password"');
  });
});

describe('LoginForm password field layout (show-password overlap regression)', () => {
  /**
   * Bug (user report): the "Show password" button overlapped the typed
   * password characters. Root cause: the input reserves space on its
   * inline-END in ITS OWN dir="ltr" context (physical RIGHT), while the
   * absolutely-positioned button resolved `end-2` in the page's inherited
   * dir="rtl" context (physical LEFT) — directly over the first typed
   * characters, with the 86px reserve left unused on the other side.
   * Fix: the positioning wrapper span carries dir="ltr" too, so the input
   * reserve (pe-[86px]) and the button inset (end-2) always resolve on the
   * SAME physical side, in every page direction (RTL Arabic and LTR FR/EN).
   */
  function passwordFieldHtml(): string {
    const html = renderToString(chain(createElement(LoginScreen)));
    const marker = 'class="relative block" dir="ltr"';
    const start = html.indexOf(marker);
    expect(start).toBeGreaterThan(-1);
    const end = html.indexOf('</span>', start); // wrapper span has no nested span
    return html.slice(start, end);
  }

  it('keeps the password input and the show-password button in ONE direction context', () => {
    const field = passwordFieldHtml();
    expect(field).toContain('pe-[86px]');   // text reserve stays on the inline-end
    expect(field).toContain('end-2');       // button inset uses the same inline-end
    expect(field).toContain('type="password"');
    expect(field).toContain('autoComplete="current-password"');
  });

  it('preserves the show/hide toggle wiring (button does not submit or clear the field)', () => {
    const field = passwordFieldHtml();
    expect(field).toContain('type="button"');            // never a submit button
    expect(field).toContain('إظهار');                     // default hidden-state label (ar source key)
    expect(field).toContain('value=""');                 // controlled input starts empty; toggle never sets a value
  });
});

describe('OwnerRegisterScreen password field layout (show-password overlap regression)', () => {
  /**
   * Same defect class as the login field: the input reserved 86px on its
   * inline-END in its own dir="ltr" context (physical right) while the
   * absolutely-positioned show/hide button resolved `end-2` in the page's
   * inherited dir="rtl" context (physical left) — overlapping the first typed
   * characters. Fix: the positioning wrapper span carries dir="ltr" too, so
   * the reserve and the button inset always sit on the SAME physical side in
   * RTL (ar) and LTR (fr/en) page directions.
   * Field inventory (req: check ALL password fields incl. confirmation): this
   * page has exactly ONE password field (new-password) — there is no
   * confirmation-password field on the owner registration form.
   */
  it('keeps the single password field and its toggle in ONE direction context', () => {
    const html = renderToString(chain(createElement(OwnerRegisterScreen, { onSwitchToLogin: () => undefined })));
    // exactly one password input and one toggle button on this page:
    expect(html.split('type="password"').length - 1).toBe(1);
    const marker = 'class="relative block" dir="ltr"';
    const start = html.indexOf(marker);
    expect(start).toBeGreaterThan(-1);
    const end = html.indexOf('</span>', start); // wrapper span has no nested span
    const field = html.slice(start, end);
    expect(field).toContain('pe-[86px]');                   // text reserve on the inline-end
    expect(field).toContain('end-2');                       // button inset in the SAME direction context
    expect(field).toContain('autoComplete="new-password"');
    expect(field).toContain('minLength="12"');
    expect(field).toContain('type="button"');               // toggle never submits
    expect(field).toContain('إظهار');                        // default hidden-state label
    expect(field).toContain('value=""');                    // controlled value empty; toggle never modifies it
  });
});
