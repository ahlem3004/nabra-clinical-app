import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useTranslation } from '../components/LocaleHelpers';
import { AnimatedText } from '../components/MotionShell';
import { animatePageEnter } from '../motion/gsapMotion';
import { SessionEstablishError, useAuth } from '../state/AuthStore';
import { ApiError } from '../services/api';
import {
  toRegistrationPayload,
  validateOwnerRegistration,
  type OwnerRegistrationValues,
} from '../state/ownerRegistration';

/**
 * PUBLIC owner self-registration screen ("إنشاء حساب مالك عيادة").
 *
 * Reachable from the login screen at ANY time — including after the one-time
 * bootstrap completed (which is exactly when this flow matters). Requests
 * POST /api/auth/register-owner: the backend creates the independent User +
 * Clinic + OWNER membership and responds with the SAME session cookie as
 * login, so a successful registration lands the new owner directly in their
 * own clinic dashboard. There is NO bootstrap token here — the one-time
 * bootstrap screen stays a separate, operator-only flow.
 *
 * Error copy mirrors the backend contract without inventing distinctions:
 * 409 → account/clinic conflicts (friendly, non-technical), 429 → throttled,
 * everything else → generic retry message. No sensitive details are echoed.
 */
export function OwnerRegisterScreen({ onSwitchToLogin }: { onSwitchToLogin: () => void }) {
  const { t, dark } = useTranslation();
  const { registerOwner } = useAuth();
  const [values, setValues] = useState<OwnerRegistrationValues>({
    clinicName: '',
    firstName: '',
    lastName: '',
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => animatePageEnter(cardRef.current), []);

  const set = (key: keyof OwnerRegistrationValues) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setValues((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);
    const validation = validateOwnerRegistration(values);
    if (validation) {
      setError(t(validation));
      return;
    }
    setSubmitting(true);
    try {
      // Success: the backend session cookie is set; AuthStore reloads the
      // session and the gate renders the new owner's clinic dashboard.
      await registerOwner(toRegistrationPayload(values));
      return;
    } catch (err) {
      if (err instanceof SessionEstablishError) {
        setError(t('تعذر تثبيت الجلسة على المتصفح. تأكد من الاتصال أو إعدادات الخصوصية ثم أعد المحاولة.'));
      } else if (err instanceof ApiError && err.status === 409) {
        setError(t('يوجد حساب بهذا البريد الإلكتروني أو اسم عيادة مشابه. سجّل الدخول أو اختر اسماً آخر.'));
      } else if (err instanceof ApiError && err.status === 429) {
        setError(t('محاولات كثيرة. أعد المحاولة بعد قليل.'));
      } else {
        setError(t('تعذر إنشاء الحساب. تحقق من البيانات والاتصال ثم أعد المحاولة.'));
      }
      // Recovery without losing the orthophoniste's input: values stay in the
      // form; they can fix the field and resubmit, or go back to login.
      setNotice(t('يمكنك تصحيح البيانات وإعادة المحاولة، أو التبديل إلى تسجيل الدخول.'));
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
      className={`min-h-screen w-full flex items-center justify-center px-4 py-10 relative overflow-x-hidden overflow-y-auto ${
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
        ref={cardRef}
        className={`w-full max-w-[440px] rounded-[24px] border backdrop-blur-md p-7 relative z-10 ${
          dark
            ? 'bg-[#1D2B3F]/95 border-[#35445A] shadow-[0_8px_24px_rgba(0,0,0,0.34)]'
            : 'bg-white/88 border-white/95 shadow-[0_8px_20px_rgba(15,23,42,0.06)]'
        }`}
      >
        <div className="flex flex-col items-center gap-3 mb-5">
          <BrandMark />
          <AnimatedText
            as="p"
            mode="words"
            text={t('إنشاء حساب مالك عيادة جديد — عيادتك الخاصة ببياناتها المستقلة')}
            className={`text-[12px] text-center ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}
          />
        </div>

        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>{t('اسم العيادة')}</span>
            <input
              type="text"
              name="clinicName"
              autoComplete="organization"
              required
              maxLength={120}
              value={values.clinicName}
              onChange={set('clinicName')}
              className={inputClass}
              disabled={submitting}
            />
          </label>

          <div className="flex flex-col min-[380px]:flex-row gap-3">
            <label className="flex flex-col gap-1.5 flex-1 min-w-0">
              <span className={labelClass}>{t('الاسم الشخصي')}</span>
              <input
                type="text"
                name="firstName"
                autoComplete="given-name"
                required
                maxLength={80}
                value={values.firstName}
                onChange={set('firstName')}
                className={inputClass}
                disabled={submitting}
              />
            </label>
            <label className="flex flex-col gap-1.5 flex-1 min-w-0">
              <span className={labelClass}>{t('الاسم العائلي')}</span>
              <input
                type="text"
                name="lastName"
                autoComplete="family-name"
                required
                maxLength={80}
                value={values.lastName}
                onChange={set('lastName')}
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
              autoCapitalize="none"
              autoCorrect="off"
              inputMode="email"
              required
              value={values.email}
              onChange={set('email')}
              className={inputClass}
              dir="ltr"
              disabled={submitting}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>{t('كلمة المرور (12 حرفاً على الأقل)')}</span>
            <span className="relative block" dir="ltr">
              <input
                type={showPassword ? 'text' : 'password'}
                name="new-password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                value={values.password}
                onChange={set('password')}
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
          {notice && !error && (
            <div
              role="status"
              className={`flex items-center gap-2 rounded-[12px] border px-3 py-2.5 text-[12px] ${
                dark ? 'bg-[#1E2A44]/80 border-[#35445A] text-[#CBD5E1]' : 'bg-[#EEF4FD] border-[#D6E4FF] text-[#314158]'
              }`}
            >
              <Icon name="information-outline" size={16} color={dark ? '#93C5FD' : '#0037B0'} />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={
              submitting ||
              !values.clinicName.trim() ||
              !values.firstName.trim() ||
              !values.lastName.trim() ||
              !values.email.trim() ||
              values.password.length < 12
            }
            className="mt-1 flex items-center justify-center gap-2 rounded-[12px] px-4 py-3 text-[14px] font-semibold text-white cursor-pointer transition-all active:scale-[0.985] disabled:opacity-60 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(225deg, #0037B0 0%, #2563EB 100%)' }}
          >
            <Icon name="account-plus-outline" size={18} color="#FFFFFF" />
            <span>{submitting ? t('جارٍ إنشاء الحساب...') : t('إنشاء الحساب والدخول')}</span>
          </button>

          <button
            type="button"
            onClick={onSwitchToLogin}
            className={`mt-1 text-center text-[12px] font-medium cursor-pointer hover:underline ${
              dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'
            }`}
          >
            {t('لديك حساب بالفعل؟ تسجيل الدخول')}
          </button>
        </form>

        <p className={`mt-5 text-center text-[10px] leading-[16px] ${dark ? 'text-[#94A3B8]' : 'text-[#687488]'}`}>
          {t('يُنشأ حساب مالك عيادة مستقل — لا يُنضم إلى عيادة قائمة. بيانات المرضى تبقى محمية داخل عيادتك.')}
        </p>
      </div>
    </div>
  );
}
