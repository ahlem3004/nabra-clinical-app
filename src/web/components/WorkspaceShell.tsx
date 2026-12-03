import { useState, type PropsWithChildren, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { primaryNav, routePaths } from '../../navigation/routes';
import { BrandMark } from './BrandMark';
import { Icon, type IconName } from './Icon';
import { InstallAppButton } from './InstallAppButton';
import { useTranslation, useWindowWidth } from './LocaleHelpers';
import { AnimatedText } from './MotionShell';
import { useAuthOptional } from '../state/AuthStore';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { APP_MODE } from '../state/appMode';

type Props = PropsWithChildren<{
  title: string;
  subtitle?: string;
  activeKey?: string;
  backHref?: string;
  contentClassName?: string;
  printMode?: boolean;
  translateTitle?: boolean;
  hideMobilePageHeader?: boolean;
  hidePageHeading?: boolean;
  headerAccessory?: ReactNode;
}>;

export function WorkspaceShell({
  children,
  title,
  subtitle,
  activeKey,
  backHref,
  contentClassName = '',
  printMode = false,
  translateTitle = true,
  hideMobilePageHeader = false,
  hidePageHeading = false,
  headerAccessory,
}: Props) {
  const width = useWindowWidth();
  const { t, locale, dark, isRtl } = useTranslation();
  const navigate = useNavigate();
  const desktop = width >= 1200;
  const [drawerOpen, setDrawerOpen] = useState(false);

  const go = (href: string) => {
    setDrawerOpen(false);
    navigate(href);
  };

  const fixedDesktopShell = desktop && !printMode;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`${fixedDesktopShell ? 'h-screen overflow-hidden' : 'min-h-screen overflow-x-clip'} w-full min-w-0 flex flex-col relative ${
        printMode ? 'bg-white' : dark ? 'bg-[#0B1220]' : 'bg-[#F7F9FF]'
      }`}
    >
      {!printMode && <AmbientCanvas dark={dark} />}

      <div className={`flex-1 min-h-0 w-full min-w-0 flex ${desktop ? 'flex-row' : 'flex-col'} relative z-10`}>
        {!printMode && desktop && <DesktopSidebar activeKey={activeKey} navigate={go} />}

        <div
          className={`flex-1 min-w-0 flex flex-col relative ${
            fixedDesktopShell ? 'h-full min-h-0 overflow-y-auto' : ''
          }`}
          style={fixedDesktopShell ? { scrollbarGutter: 'stable' } : undefined}
        >
          {!printMode && !desktop && <MobileBar onMenu={() => setDrawerOpen(true)} />}

          <main
            className={`w-full min-w-0 flex flex-col ${fixedDesktopShell ? 'shrink-0' : 'flex-1'} ${
              printMode
                ? 'max-w-[900px] mx-auto px-3 py-[10px] gap-3 bg-white'
                : desktop
                  ? 'px-8 pt-7 pb-10 max-w-[1680px] mx-auto gap-8'
                  : 'px-4 pt-4 pb-[calc(96px+env(safe-area-inset-bottom))] gap-8'
            } ${contentClassName}`}
          >
            {!printMode && !hidePageHeading && (desktop || !hideMobilePageHeader) && (
              <div className="w-full min-w-0 flex flex-row flex-wrap justify-between items-center gap-3 sm:gap-4 relative z-[20]">
                <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] min-w-0 flex flex-col items-stretch gap-2">
                  <div className="w-full min-w-0 flex flex-row items-start gap-[10px]">
                    {backHref && (
                      <button
                        type="button"
                        onClick={() => go(backHref)}
                        aria-label={t('العودة')}
                        className={`w-9 h-9 rounded-[11px] flex items-center justify-center border shrink-0 cursor-pointer transition-colors ${
                          dark
                            ? 'bg-[#172235]/85 border-[#35445A] hover:bg-[#202D42]'
                            : 'bg-white/80 border-white/95 hover:bg-white'
                        }`}
                      >
                        <Icon name="arrow-right" size={18} color={dark ? '#60A5FA' : '#0037B0'} />
                      </button>
                    )}
                    <AnimatedText
                      as="h1"
                      mode="typewriter"
                      text={translateTitle ? t(title) : title}
                      triggerKey={activeKey ?? title}
                      className={`max-w-full shrink min-w-0 font-bold text-[22px] leading-[30px] sm:text-[28px] sm:leading-[38px] text-start m-0 ${
                        dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'
                      }`}
                    />
                  </div>
                  {subtitle && (
                    <AnimatedText
                      as="p"
                      mode="words"
                      text={t(subtitle)}
                      triggerKey={activeKey ?? title}
                      delay={0.08}
                      className={`w-full min-w-0 text-[13px] leading-[21px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#5D6779]'}`}
                    />
                  )}
                </div>
                {headerAccessory && (
                  <div className="w-full sm:w-auto max-w-full flex flex-row flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
                    {headerAccessory}
                  </div>
                )}
              </div>
            )}

            {children}
          </main>
        </div>
      </div>

      {!printMode && !desktop && <MobileBottomBar activeKey={activeKey} navigate={go} />}
      {!printMode && !desktop && drawerOpen && (
        <Drawer onClose={() => setDrawerOpen(false)} activeKey={activeKey} navigate={go} locale={locale} />
      )}
    </div>
  );
}

function AmbientCanvas({ dark }: { dark: boolean }) {
  if (dark) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
        style={{ background: 'linear-gradient(225deg, #0E192E 0%, #0B1220 55%, #0D1628 100%)' }}
      >
        <div
          className="absolute -top-[100px] -left-[30px] w-[115%] h-[180px] rounded-[130px] bg-[rgba(56,189,248,0.055)]"
          style={{ transform: 'rotate(-6deg)' }}
        />
        <div
          className="absolute bottom-[30px] -right-[120px] w-[120%] h-[160px] rounded-[140px] bg-[rgba(37,99,235,0.075)]"
          style={{ transform: 'rotate(-8deg)' }}
        />
        <div className="absolute w-[280px] h-[280px] top-[70px] -right-[120px] rounded-[140px] bg-[rgba(56,189,248,0.045)]" />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      style={{ background: 'linear-gradient(225deg, #E7F2FF 0%, #F7F9FF 50%, #EEF4FD 100%)' }}
    >
      <div
        className="absolute -top-[95px] -left-[30px] w-[115%] h-[170px] rounded-[120px] bg-[rgba(56,189,248,0.08)]"
        style={{ transform: 'rotate(-6deg)' }}
      />
      <div
        className="absolute bottom-[30px] -right-[120px] w-[120%] h-[150px] rounded-[140px] bg-[rgba(37,99,235,0.05)]"
        style={{ transform: 'rotate(-8deg)' }}
      />
      <div className="absolute w-[260px] h-[260px] top-[80px] -right-[120px] rounded-[140px] bg-[rgba(56,189,248,0.05)]" />
    </div>
  );
}

function DesktopSidebar({ activeKey, navigate }: { activeKey?: string; navigate: (href: string) => void }) {
  const { locale, dark } = useTranslation();
  return (
    <aside
      className={`w-[252px] xl:w-[272px] h-full shrink-0 overflow-y-auto px-5 xl:px-6 pt-[26px] pb-[22px] flex flex-col justify-between gap-6 backdrop-blur-md border-e ${
        dark
          ? 'bg-[#172235]/85 border-[#35445A] shadow-[0_3px_18px_rgba(0,0,0,0.22)]'
          : 'bg-white/76 border-white/90 shadow-[0_3px_18px_rgba(15,23,42,0.05)]'
      }`}
    >
      <div>
        <div className="flex flex-row items-center justify-between px-1 mb-[30px]">
          <BrandMark />
          <span className={`px-2 py-[3px] rounded-full font-medium text-[10px] ${dark ? 'bg-[#1D2D45] text-[#93C5FD]' : 'bg-[#E7F2FF] text-[#0037B0]'}`}>
            {locale.toUpperCase()}
          </span>
        </div>
        <nav className="flex flex-col gap-[5px]">
          {primaryNav.map((item) => (
            <NavItem key={item.key} item={item} active={activeKey === item.key} onPress={() => navigate(item.href)} />
          ))}
        </nav>
      </div>
      <SidebarFooter />
    </aside>
  );
}

function SidebarFooter() {
  const { t, locale, dark } = useTranslation();
  const { setPreference } = useDemoClinicalStore();
  const activeLang = locale.toUpperCase();
  const IS_API_MODE = APP_MODE === 'api';
  const accentColor = dark ? '#60A5FA' : '#0037B0';
  return (
    <div className={`pt-[19px] border-t flex flex-col gap-4 ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.4)]'}`}>
      {IS_API_MODE ? (
        <div
          className={`p-[13px] rounded-[15px] border flex flex-col gap-2 ${
            dark ? 'bg-[#202D42]/85 border-[#35445A]' : 'bg-[rgba(238,244,253,0.8)] border-white/95'
          }`}
        >
          <div className="flex flex-row items-center gap-[7px]">
            <Icon name="shield-check-outline" size={18} color={accentColor} />
            <span className={`font-semibold text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('بيانات سريرية محمية')}</span>
          </div>
          <p className={`text-[10px] leading-[17px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
            {t('بيانات المرضى محفوظة على خادم العيادة. التحليلات داعمة للقرار ولا تُعد تشخيصاً — القرار النهائي للأخصائي.')}
          </p>
        </div>
      ) : (
        <div
          className={`p-[13px] rounded-[15px] border flex flex-col gap-2 ${
            dark ? 'bg-[#202D42]/85 border-[#35445A]' : 'bg-[rgba(238,244,253,0.8)] border-white/95'
          }`}
        >
          <div className="flex flex-row items-center gap-[7px]">
            <Icon name="shield-check-outline" size={18} color={accentColor} />
            <span className={`font-semibold text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('بيئة عرض تجريبية')}</span>
          </div>
          <p className={`text-[10px] leading-[17px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
            {t('بيانات العرض تجريبية. تتطلب القياسات والتفسيرات مراجعة المختص، ولا تصدر المنصة تشخيصاً آلياً.')}
          </p>
        </div>
      )}
      <div className="flex flex-row justify-between items-center">
        <span className={`font-medium text-[10px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t('اللغة المفعلة')}</span>
        <div className="flex flex-row gap-2 items-center">
          {(['AR', 'FR', 'EN'] as const).map((lang) => {
            const selected = lang === activeLang;
            const targetLocale = lang.toLowerCase() as 'ar' | 'fr' | 'en';
            return (
              <button
                type="button"
                key={lang}
                aria-pressed={selected}
                onClick={() => !selected && void setPreference('locale', targetLocale)}
                className={`font-mono-code text-[10px] px-[6px] py-1 rounded-[5px] cursor-pointer transition-colors ${
                  selected
                    ? dark
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#0037B0] text-white'
                    : dark
                      ? 'text-[#C0CAD8] hover:bg-white/[0.06]'
                      : 'text-[#69768B] hover:bg-black/5'
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>
      </div>
      <SessionFooterSection />
      <InstallAppButton variant="sidebar" />
    </div>
  );
}

/**
 * P2h session controls (API mode only; renders nothing in demo mode):
 * active-clinic switcher (POST /api/users/me/active-clinic — affects only the
 * current session) and logout. Authorization stays server-side; this UI
 * merely requests the switch and reflects the backend-confirmed result.
 */
function SessionFooterSection() {
  const auth = useAuthOptional();
  const { t, dark } = useTranslation();
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!auth || auth.status !== 'authenticated' || !auth.session) return null;
  const { session, switchClinic, logout } = auth;

  const changeClinic = async (clinicId: string) => {
    if (switchingId || clinicId === session.activeClinicId) return;
    setError(null);
    setSwitchingId(clinicId);
    try {
      await switchClinic(clinicId);
    } catch {
      setError(t('تعذر تغيير العيادة. حاول مجدداً.'));
    } finally {
      setSwitchingId(null);
    }
  };

  const selectClass = `w-full rounded-[10px] border px-2 py-1.5 text-[11px] outline-none cursor-pointer ${
    dark
      ? 'bg-[#1B2A3F]/80 border-[#35445A] text-[#F1F5F9]'
      : 'bg-white/85 border-[rgba(196,197,215,0.6)] text-[#0F172A]'
  }`;

  return (
    <div className="flex flex-col gap-2">
      <span className={`font-medium text-[10px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
        {t('العيادة النشطة')}
      </span>
      <select
        aria-label={t('العيادة النشطة')}
        value={session.activeClinicId ?? ''}
        onChange={(e) => void changeClinic(e.target.value)}
        disabled={switchingId !== null}
        className={selectClass}
        dir="ltr"
      >
        {session.activeClinicId === null && <option value="">—</option>}
        {session.memberships.map((m) => (
          <option key={m.id} value={m.clinicId}>
            {m.clinic.name} · {m.role}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className={`text-[10px] ${dark ? 'text-[#FCA5A5]' : 'text-[#B91C1C]'}`}>
          {error}
        </span>
      )}
      <button
        type="button"
        onClick={() => void logout()}
        className={`flex flex-row items-center gap-2 rounded-[10px] border px-2 py-1.5 text-[11px] cursor-pointer ${
          dark
            ? 'border-[#35445A] text-[#C0CAD8] hover:bg-[#1B2A3F]'
            : 'border-[rgba(196,197,215,0.6)] text-[#596579] hover:bg-black/5'
        }`}
      >
        <Icon name="logout" size={14} color={dark ? '#C0CAD8' : '#596579'} />
        <span>{t('تسجيل الخروج')}</span>
      </button>
    </div>
  );
}

function NavItem({
  item,
  active,
  onPress,
}: {
  item: (typeof primaryNav)[number];
  active: boolean;
  onPress: () => void;
}) {
  const { t, dark } = useTranslation();
  return (
    <button
      type="button"
      onClick={onPress}
      className={`min-h-[48px] w-full relative overflow-hidden flex flex-row items-center gap-[13px] px-[13px] rounded-[12px] cursor-pointer transition-all active:scale-[0.985] ${
        active
          ? 'shadow-[0_4px_10px_rgba(37,99,235,0.24)]'
          : dark
            ? 'hover:bg-white/[0.05]'
            : 'hover:bg-black/5'
      }`}
      style={active ? { background: 'linear-gradient(225deg, #0037B0 0%, #2563EB 100%)' } : undefined}
    >
      <Icon name={item.icon as IconName} size={20} color={active ? '#FFFFFF' : dark ? '#CBD5E1' : '#566276'} />
      <span
        className={`flex-1 text-start font-medium text-[13px] leading-[20px] ${
          active ? 'text-white' : dark ? 'text-[#CBD5E1]' : 'text-[#566276]'
        }`}
      >
        {t(item.label)}
      </span>
      {active && <span className="w-[3px] h-5 rounded-[3px] bg-white" />}
    </button>
  );
}

function MobileBar({ onMenu }: { onMenu: () => void }) {
  const { t, dark } = useTranslation();
  return (
    <header
      dir="ltr"
      className={`sticky top-0 min-h-[60px] sm:min-h-[64px] px-3 sm:px-4 flex flex-row items-center justify-between gap-2 border-b backdrop-blur-md z-30 ${
        dark ? 'bg-[#172235]/90 border-[#35445A]' : 'bg-white/90 border-white/92'
      }`}
    >
      <div dir="ltr" className="flex flex-row items-center gap-2 sm:gap-[9px] shrink-0">
        <BrandMark compact />
        <span className={`font-semibold text-[15px] sm:text-[16px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('نَبْرَة')}</span>
      </div>
      <button
        type="button"
        onClick={onMenu}
        aria-label={t('فتح القائمة')}
        className={`w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[11px] border flex items-center justify-center cursor-pointer ${
          dark ? 'bg-[#202D42] border-[#35445A]' : 'bg-white/80 border-white/92'
        }`}
      >
        <Icon name="menu" size={21} color={dark ? '#F1F5F9' : '#0F172A'} />
      </button>
    </header>
  );
}

function MobileBottomBar({ activeKey, navigate }: { activeKey?: string; navigate: (href: string) => void }) {
  const { t, dark } = useTranslation();
  const tabs = [primaryNav[0], primaryNav[1], primaryNav[2], primaryNav[4]];
  return (
    <nav
      className={`fixed left-0 right-0 bottom-0 min-h-[69px] px-2 pt-[6px] pb-[max(8px,env(safe-area-inset-bottom))] flex flex-row justify-around items-center border-t backdrop-blur-md z-30 ${
        dark
          ? 'bg-[#172235]/95 border-[#35445A] shadow-[0_-4px_16px_rgba(0,0,0,0.3)]'
          : 'bg-white/93 border-white/95 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]'
      }`}
    >
      {tabs.map((item) => {
        const active = activeKey === item.key;
        const label =
          item.key === 'dashboard'
            ? 'الرئيسية'
            : item.key === 'assessments'
              ? 'التقييمات'
              : item.key === 'reports'
                ? 'التقارير'
                : item.label;
        return (
          <button
            type="button"
            key={item.key}
            onClick={() => navigate(item.href)}
            className="flex-1 min-w-0 px-1 flex flex-col items-center gap-[3px] cursor-pointer"
          >
            <span
              className={`w-[46px] h-[30px] rounded-[14px] flex items-center justify-center transition-colors ${
                active ? (dark ? 'bg-[#2563EB]' : 'bg-[#0037B0]') : ''
              }`}
            >
              <Icon name={item.icon as IconName} size={20} color={active ? '#FFFFFF' : dark ? '#94A3B8' : '#69768B'} />
            </span>
            <span
              className={`font-medium text-[10px] leading-[13px] truncate max-w-full ${
                active ? (dark ? 'text-[#93C5FD] font-semibold' : 'text-[#0037B0] font-semibold') : dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'
              }`}
            >
              {t(label)}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

function Drawer({
  onClose,
  activeKey,
  navigate,
  locale,
}: {
  onClose: () => void;
  activeKey?: string;
  navigate: (href: string) => void;
  locale: 'ar' | 'fr' | 'en';
}) {
  const { t, dark } = useTranslation();
  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[1px]" onClick={onClose} aria-label={t('إغلاق القائمة')} />
      <aside
        className={`fixed top-0 start-0 bottom-0 w-[min(340px,84vw)] px-5 pt-[19px] pb-5 border-e flex flex-col z-40 shadow-[0_0_28px_rgba(15,23,42,0.2)] overflow-y-auto ${
          dark ? 'bg-[#172235] border-[#35445A]' : 'bg-[rgba(250,252,255,0.98)] border-white/90'
        }`}
      >
        <div className={`flex flex-row items-center justify-between pb-5 border-b ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.35)]'}`}>
          <BrandMark />
          <button
            type="button"
            onClick={onClose}
            aria-label={t('إغلاق القائمة')}
            className={`w-9 h-9 rounded-[11px] flex items-center justify-center cursor-pointer ${
              dark ? 'bg-[#1D2D45]' : 'bg-[#E7F2FF]'
            }`}
          >
            <Icon name="close" size={21} color={dark ? '#F1F5F9' : '#0F172A'} />
          </button>
        </div>
        <div className="pt-[19px] flex flex-col gap-[5px]">
          {primaryNav.map((item) => (
            <NavItem
              key={item.key}
              item={item}
              active={activeKey === item.key}
              onPress={() => {
                onClose();
                navigate(item.href);
              }}
            />
          ))}
        </div>
        <div className="mt-auto pt-4">
          <SidebarFooter />
        </div>
      </aside>
    </div>
  );
}


export function PageSection({
  title,
  subtitle,
  children,
  className = '',
}: PropsWithChildren<{ title: string; subtitle?: string; className?: string }>) {
  const { t, dark } = useTranslation();
  return (
    <section data-gsap-stagger className={`w-full min-w-0 flex flex-col gap-4 ${className}`}>
      <div className="w-full min-w-0 flex flex-row items-start justify-between gap-[10px]">
        <div className="flex-1 min-w-0 flex flex-col items-stretch gap-2">
          <h2 className={`w-full min-w-0 font-semibold text-[20px] leading-[30px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t(title)}
          </h2>
          {subtitle && (
            <p className={`w-full min-w-0 text-[12px] leading-[20px] text-start m-0 ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
              {t(subtitle)}
            </p>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

export function Surface({
  children,
  className = '',
  contentClassName = '',
}: PropsWithChildren<{ className?: string; contentClassName?: string }>) {
  const { dark } = useTranslation();
  return (
    <div
      className={`w-full min-w-0 rounded-[24px] border backdrop-blur-md transition-colors ${
        dark
          ? 'border-[#334663] bg-[#172235]/85 shadow-[0_7px_18px_rgba(0,0,0,0.3)] ring-1 ring-inset ring-white/[0.04]'
          : 'border-white/95 bg-white/80 shadow-[0_7px_16px_rgba(15,23,42,0.055)] ring-1 ring-inset ring-white/60'
      } ${className}`}
    >
      <div className={`w-full min-w-0 p-[18px] flex flex-col gap-[14px] ${contentClassName}`}>{children}</div>
    </div>
  );
}

export function DemoNotice({ children = 'بيانات تجريبية — لا تمثل ملفاً أو نتيجة سريرية حقيقية.' }: PropsWithChildren) {
  const { t, dark } = useTranslation();
  return (
    <div
      className={`w-full min-w-0 flex flex-row items-start gap-2 px-3 py-[11px] rounded-[10px] border ${
        dark ? 'bg-[#1D2D45]/95 border-[#35445A]' : 'bg-[rgba(234,241,255,0.9)] border-[#CFDCFA]'
      }`}
    >
      <Icon name="information-outline" size={17} color={dark ? '#93C5FD' : '#0037B0'} />
      <span className={`flex-1 min-w-0 text-start font-medium text-[11px] leading-[19px] ${dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'}`}>
        {typeof children === 'string' ? t(children) : children}
      </span>
    </div>
  );
}
