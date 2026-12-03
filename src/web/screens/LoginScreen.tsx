import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useTranslation } from '../components/LocaleHelpers';
import { AnimatedText } from '../components/MotionShell';
import { animatePageEnter } from '../motion/gsapMotion';
import { SessionEstablishError, useAuth } from '../state/AuthStore';
import { OwnerRegisterScreen } from './OwnerRegisterScreen';
import { ApiError } from '../services/api';

/**
 * P2h login screen (API mode only). Matches the existing glass/RTL design
 * language without touching clinical screens. Error copy is deliberately
 * GENERIC — the backend returns identical responses for unknown email,
 * wrong password, inactive account, and no eligible clinic membership, and
 * the UI must not invent distinctions the server does not make.
 */
/**
 * Auth-gate login screen. Anonymous visitors can choose Login OR
 * "Create Owner Account" — the public self-registration flow (reachable at
 * ANY time, including after the one-time bootstrap completed). The
 * bootstrap screen itself remains a separate operator-only flow shown only
 * while GET /auth/status reports no owner exists.
 */
export function LoginScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  if (mode === 'register') {
    return <OwnerRegisterScreen onSwitchToLogin={() => setMode('login')} />;
  }
  return <LoginForm onSwitchToRegister={() => setMode('register')} />;
}

function LoginForm({ onSwitchToRegister }: { onSwitchToRegister: () => void }) {
  const { t, dark } = useTranslation();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => animatePageEnter(cardRef.current), []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      // AuthProvider restores the session and the gate renders the app.
    } catch (err) {
      if (err instanceof SessionEstablishError) {
        setError(t('تعذر تثبيت الجلسة على المتصفح. تأكد من الاتصال أو إعدادات الخصوصية ثم أعد المحاولة.'));
      } else {
        setError(
          err instanceof ApiError && err.status === 429
            ? t('محاولات كثيرة. أعد المحاولة بعد قليل.')
            : t('تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.'),
        );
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
        className={`w-full max-w-[400px] rounded-[24px] border backdrop-blur-md p-7 relative z-10 ${
          dark
            ? 'bg-[#1D2B3F]/95 border-[#35445A] shadow-[0_8px_24px_rgba(0,0,0,0.34)]'
            : 'bg-white/88 border-white/95 shadow-[0_8px_20px_rgba(15,23,42,0.06)]'
        }`}
      >
        <div className="flex flex-col items-center gap-3 mb-6">
          <BrandMark />
          <AnimatedText
            as="p"
            mode="words"
            text={t('مساحة العمل السريرية')}
            className={`text-[12px] ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}
          />
        </div>

        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <label className="flex flex-col gap-1.5">
            <span className={`text-[12px] font-medium ${dark ? 'text-[#CBD5E1]' : 'text-[#314158]'}`}>
              {t('البريد الإلكتروني')}
            </span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              dir="ltr"
              disabled={submitting}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={`text-[12px] font-medium ${dark ? 'text-[#CBD5E1]' : 'text-[#314158]'}`}>
              {t('كلمة المرور')}
            </span>
            <span className="relative block" dir="ltr">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                required
                minLength={12}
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

          <button
            type="submit"
            disabled={submitting || !email.trim() || !password}
            className="mt-1 flex items-center justify-center gap-2 rounded-[12px] px-4 py-3 text-[14px] font-semibold text-white cursor-pointer transition-all active:scale-[0.985] disabled:opacity-60 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(225deg, #0037B0 0%, #2563EB 100%)' }}
          >
            <Icon name="logout" size={18} color="#FFFFFF" />
            <span>{submitting ? t('جارٍ التحقق...') : t('تسجيل الدخول')}</span>
          </button>
        </form>

        <button
          type="button"
          onClick={onSwitchToRegister}
          className={`mt-4 w-full text-center text-[12px] font-medium cursor-pointer hover:underline ${
            dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'
          }`}
        >
          {t('إنشاء حساب مالك عيادة جديد')}
        </button>

        <p className={`mt-5 text-center text-[10px] leading-[16px] ${dark ? 'text-[#94A3B8]' : 'text-[#687488]'}`}>
          {t('بيانات العرض تجريبية. تتطلب القياسات والتفسيرات مراجعة المختص، ولا تصدر المنصة تشخيصاً آلياً.')}
        </p>
      </div>
    </div>
  );
}
