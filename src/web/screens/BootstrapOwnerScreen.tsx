import { useState } from 'react';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useTranslation } from '../components/LocaleHelpers';
import { useAuth } from '../state/AuthStore';
import { ApiError } from '../services/api';
import { authApi, type RegisterInitialOwnerPayload } from '../services/authApi';

/**
 * Initial owner bootstrap screen (API mode only; auth-gate swap-in).
 *
 * Shown ONLY when GET /api/auth/status reports { bootstrapped: false } — i.e.
 * the deployment has no initial owner yet. The setup is still protected by
 * the backend's deployment-time BOOTSTRAP_TOKEN (X-Bootstrap-Token header,
 * constant-time comparison): the token is entered by the operator here,
 * transmitted only to POST /auth/bootstrap-owner, and never stored, logged,
 * or echoed. The backend refuses with a generic 403 on a missing/wrong token
 * and with 409 once an owner exists — the UI never invents distinctions.
 * No public registration exists anywhere; this screen only surfaces the
 * backend's existing one-shot mechanism.
 */
export function BootstrapOwnerScreen() {
  const { t, dark } = useTranslation();
  const { login, refresh } = useAuth();
  const [clinicName, setClinicName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fieldError = (): string | null => {
    const trimmedEmail = email.trim();
    if (!clinicName.trim()) return t('أدخل اسم العيادة.');
    if (clinicName.trim().length > 120) return t('اسم العيادة طويل جداً.');
    if (!firstName.trim() || !lastName.trim()) return t('أدخل اسم المالك الأول.');
    if (firstName.trim().length > 80 || lastName.trim().length > 80) return t('الاسم طويل جداً.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 254)
      return t('أدخل بريداً إلكترونياً صالحاً.');
    if (password.length < 12 || password.length > 128)
      return t('كلمة المرور يجب أن تكون من 12 إلى 128 حرفاً.');
    if (!bootstrapToken.trim()) return t('أدخل رمز التهيئة (BOOTSTRAP_TOKEN) المنشأ عند النشر.');
    return null;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);
    const validation = fieldError();
    if (validation) {
      setError(validation);
      return;
    }
    setSubmitting(true);
    const payload: RegisterInitialOwnerPayload = {
      email: email.trim().toLowerCase(),
      password,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      clinicName: clinicName.trim(),
    };
    try {
      await authApi.bootstrapOwner(payload, bootstrapToken.trim());
      // Success: open the application immediately with the same credentials
      // (POST /auth/login sets the session cookie; loadSession follows).
      try {
        await login(payload.email, password);
        return; // gate renders the authenticated app.
      } catch {
        setNotice(t('تم إنشاء حساب المالك الأول بنجاح. يمكنك الآن تسجيل الدخول.'));
        await refresh(); // re-probe status → gate now shows the login screen.
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setNotice(t('تم إنشاء المالك الأول مسبقاً. يمكنك تسجيل الدخول.'));
        await refresh();
      } else if (err instanceof ApiError && err.status === 429) {
        setError(t('محاولات كثيرة. أعد المحاولة بعد قليل.'));
      } else if (err instanceof ApiError && err.status === 403) {
        setError(t('رمز التهيئة غير صحيح أو أن التهيئة غير مفعّلة على الخادم.'));
      } else {
        setError(t('تعذر إنشاء حساب المالك. تحقق من الاتصال وأعد المحاولة.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = `w-full rounded-[12px] border px-3 py-2.5 text-[14px] outline-none transition-colors ${
    dark
      ? 'bg-[#1B2A3F]/80 border-[#35445A] text-[#F1F5F9] focus:border-[#2563EB]'
      : 'bg-white/85 border-[rgba(196,197,215,0.6)] text-[#0F172A] focus:border-[#0037B0]'
  }`;
  const labelClass = `text-[12px] font-medium ${dark ? 'text-[#CBD5E1]' : 'text-[#314158]'}`;

  return (
    <div
      dir="rtl"
      className={`min-h-screen w-full flex items-center justify-center p-4 relative overflow-hidden ${
        dark ? 'bg-[#0B1220]' : 'bg-[#F7F9FF]'
      }`}
      style={{
        background: dark
          ? 'linear-gradient(225deg, #0E192E 0%, #0B1220 55%, #0D1628 100%)'
          : 'linear-gradient(225deg, #E7F2FF 0%, #F7F9FF 50%, #EEF4FD 100%)',
      }}
    >
      <div className="fixed top-4 end-4 z-20">
        <ThemeToggleButton compact />
      </div>
      <div
        className={`w-full max-w-[440px] rounded-[24px] border backdrop-blur-md p-7 relative z-10 ${
          dark
            ? 'bg-[#1D2B3F]/95 border-[#35445A] shadow-[0_8px_24px_rgba(0,0,0,0.34)]'
            : 'bg-white/88 border-white/95 shadow-[0_8px_20px_rgba(15,23,42,0.06)]'
        }`}
      >
        <div className="flex flex-col items-center gap-3 mb-5">
          <BrandMark />
          <p className={`text-[12px] ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
            {t('التهيئة الأولى للعيادة')}
          </p>
        </div>

        <p className={`mb-4 text-[11px] leading-[18px] text-start ${dark ? 'text-[#8FA3BD]' : 'text-[#687488]'}`}>
          {t(
            'هذه الخطوة تُنفَّذ مرة واحدة فقط لإنشاء أول حساب مالك وإنشاء العيادة. استخدم رمز التهيئة المنشأ عند نشر الخادم (BOOTSTRAP_TOKEN).',
          )}
        </p>

        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>{t('اسم العيادة')}</span>
            <input
              type="text"
              name="clinicName"
              autoComplete="organization"
              required
              maxLength={120}
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className={inputClass}
              disabled={submitting}
            />
          </label>

          <div className="flex gap-3">
            <label className="flex flex-col gap-1.5 flex-1">
              <span className={labelClass}>{t('الاسم الشخصي')}</span>
              <input
                type="text"
                name="firstName"
                autoComplete="given-name"
                required
                maxLength={80}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className={inputClass}
                disabled={submitting}
              />
            </label>
            <label className="flex flex-col gap-1.5 flex-1">
              <span className={labelClass}>{t('اسم العائلة')}</span>
              <input
                type="text"
                name="lastName"
                autoComplete="family-name"
                required
                maxLength={80}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className={inputClass}
                disabled={submitting}
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>{t('البريد الإلكتروني')}</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              dir="ltr"
              disabled={submitting}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>{t('كلمة المرور')}</span>
            <span className="relative block">
              <input
                type={showPassword ? 'text' : 'password'}
                name="new-password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} pe-[86px]`}
                dir="ltr"
                disabled={submitting}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer"
                style={{ color: dark ? '#93C5FD' : '#0037B0' }}
                tabIndex={-1}
              >
                {t(showPassword ? 'إخفاء' : 'إظهار')}
              </button>
            </span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>{t('رمز التهيئة')}</span>
            <span className="relative block">
              <input
                type={showPassword ? 'text' : 'password'}
                name="bootstrap-token"
                autoComplete="off"
                required
                value={bootstrapToken}
                onChange={(e) => setBootstrapToken(e.target.value)}
                className={`${inputClass} pe-[86px] font-mono-code`}
                dir="ltr"
                disabled={submitting}
              />
              <span
                className="absolute end-2 top-1/2 -translate-y-1/2 flex items-center"
                title={t('يُرسل فقط إلى الخادم في ترويسة X-Bootstrap-Token ولا يُخزَّن ولا يُسجَّل.') as string}
              >
                <Icon name="shield-lock-outline" size={16} color={dark ? '#8FA3BD' : '#687488'} />
              </span>
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className={`flex items-center gap-2 rounded-[12px] border px-3 py-2.5 text-[12px] ${
                dark
                  ? 'bg-[#3B1D24]/80 border-[#7F1D1D] text-[#FCA5A5]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              }`}
            >
              <Icon name="alert-outline" size={16} color={dark ? '#FCA5A5' : '#B91C1C'} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className={`flex items-center gap-2 rounded-[12px] border px-3 py-2.5 text-[12px] ${
                dark
                  ? 'bg-[#12331F]/80 border-[#14532D] text-[#86EFAC]'
                  : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
              }`}
            >
              <Icon name="check-circle-outline" size={16} color={dark ? '#86EFAC' : '#15803D'} />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 flex items-center justify-center gap-2 rounded-[12px] px-4 py-3 text-[14px] font-semibold text-white cursor-pointer transition-all active:scale-[0.985] disabled:opacity-60 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(225deg, #0037B0 0%, #2563EB 100%)' }}
          >
            <Icon name="shield-check-outline" size={18} color="#FFFFFF" />
            <span>{submitting ? t('جارٍ الإنشاء...') : t('إنشاء حساب المالك')}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
