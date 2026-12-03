import { useState } from 'react';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useTranslation } from '../components/LocaleHelpers';
import { useAuth } from '../state/AuthStore';
import { ApiError } from '../services/api';
import type { MembershipInfo } from '../services/authApi';

function GateFrame({ children }: { children: React.ReactNode }) {
  const { dark } = useTranslation();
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
        {children}
      </div>
    </div>
  );
}

/**
 * Shown while the session restore probe is in flight (cookie-based restore).
 */
export function SessionSplash() {
  const { t, dark } = useTranslation();
  return (
    <GateFrame>
      <div className="flex flex-col items-center gap-3 py-6">
        <BrandMark />
        <p className={`text-[12px] ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
          {t('جارٍ استعادة الجلسة...')}
        </p>
      </div>
    </GateFrame>
  );
}

/**
 * Session is valid but has no usable clinic context (P2b backend semantics):
 * the user must pick one of their ACTIVE memberships before clinical screens
 * load. The choice posts to /api/users/me/active-clinic (current session
 * only). Generic error copy mirrors the backend's uniform 403.
 */
export function ClinicSelectScreen() {
  const { t, dark } = useTranslation();
  const { session, switchClinic, logout } = useAuth();
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (membership: MembershipInfo) => {
    if (submittingId) return;
    setError(null);
    setSubmittingId(membership.clinicId);
    try {
      await switchClinic(membership.clinicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('تعذر تغيير العيادة. حاول مجدداً.'));
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <GateFrame>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-2">
          <BrandMark />
          <p className={`text-[13px] font-medium ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('اختر العيادة لبدء العمل')}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className={`rounded-[12px] border px-3 py-2.5 text-[12px] ${
              dark
                ? 'bg-[#3B1D24]/80 border-[#7F1D1D] text-[#FCA5A5]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            {error}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {(session?.memberships ?? []).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => void choose(m)}
              disabled={submittingId !== null}
              className={`flex flex-row items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-start cursor-pointer transition-all active:scale-[0.985] disabled:opacity-60 ${
                dark
                  ? 'bg-[#1B2A3F]/80 border-[#35445A] hover:border-[#2563EB]'
                  : 'bg-white/85 border-[rgba(196,197,215,0.6)] hover:border-[#0037B0]'
              }`}
            >
              <span className="flex flex-col">
                <span className={`text-[14px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {m.clinic.name}
                </span>
                <span className={`text-[11px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {m.role}
                </span>
              </span>
              <Icon
                name="chevron-right"
                size={18}
                color={submittingId === m.clinicId ? '#2563EB' : dark ? '#596579' : '#9AA6BC'}
              />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className={`flex items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 text-[12px] cursor-pointer border ${
            dark
              ? 'border-[#35445A] text-[#C0CAD8] hover:bg-[#1B2A3F]'
              : 'border-[rgba(196,197,215,0.6)] text-[#596579] hover:bg-black/5'
          }`}
        >
          <Icon name="logout" size={16} color={dark ? '#C0CAD8' : '#596579'} />
          <span>{t('تسجيل الخروج')}</span>
        </button>
      </div>
    </GateFrame>
  );
}

/**
 * Authenticated account with zero ACTIVE memberships anywhere (P2b: such a
 * user can authenticate but never gains clinic context). Recovery runs
 * through approved onboarding/membership workflows — the UI is honest about
 * it and offers logout only.
 */
export function NoClinicAccessScreen() {
  const { t, dark } = useTranslation();
  const { logout } = useAuth();
  return (
    <GateFrame>
      <div className="flex flex-col items-center gap-4 text-center">
        <BrandMark />
        <Icon name="shield-lock-outline" size={28} color={dark ? '#C0CAD8' : '#596579'} />
        <p className={`text-[13px] leading-[20px] ${dark ? 'text-[#CBD5E1]' : 'text-[#314158]'}`}>
          {t('لا يوجد عضوية نشطة في أي عيادة. تواصل مع إدارة عيادتك لتفعيل حسابك.')}
        </p>
        <button
          type="button"
          onClick={() => void logout()}
          className={`flex items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 text-[12px] cursor-pointer border ${
            dark
              ? 'border-[#35445A] text-[#C0CAD8] hover:bg-[#1B2A3F]'
              : 'border-[rgba(196,197,215,0.6)] text-[#596579] hover:bg-black/5'
          }`}
        >
          <Icon name="logout" size={16} color={dark ? '#C0CAD8' : '#596579'} />
          <span>{t('تسجيل الخروج')}</span>
        </button>
      </div>
    </GateFrame>
  );
}
