import { useState, type PropsWithChildren } from 'react';
import { useNavigate } from 'react-router-dom';
import { primaryNav, routePaths } from '../../navigation/routes';
import { BrandMark } from './BrandMark';
import { Icon, type IconName } from './Icon';
import { InstallAppButton } from './InstallAppButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { useTranslation, useWindowWidth } from './LocaleHelpers';
import { useAuthOptional } from '../state/AuthStore';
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
}: Props) {
  const width = useWindowWidth();
  const { t, locale, dark, isRtl } = useTranslation();
  const navigate = useNavigate();
  const desktop = width >= 1200;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const go = (href: string) => {
    setDrawerOpen(false);
    navigate(href);
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`min-h-screen w-full min-w-0 flex flex-col relative ${
        printMode ? 'bg-white' : dark ? 'bg-[#0B1220]' : 'bg-[#F7F9FF]'
      }`}
    >
      {!printMode && !dark && <AmbientCanvas />}

      <div className={`flex-1 w-full min-w-0 flex ${desktop ? 'flex-row' : 'flex-col'} relative z-10`}>
        {!printMode && desktop && <DesktopSidebar activeKey={activeKey} navigate={go} />}

        <div className="flex-1 min-w-0 flex flex-col relative">
          {!printMode && !desktop && (
            <MobileBar
              onMenu={() => setDrawerOpen(true)}
              onSearch={() => go(routePaths.patients)}
              onNotifications={() => setNotificationsOpen((open) => !open)}
              onProfile={() => go(routePaths.settings)}
            />
          )}
          {!printMode && !desktop && notificationsOpen && <NoticePopover />}

          <main
            className={`flex-1 w-full min-w-0 flex flex-col ${
              printMode
                ? 'max-w-[900px] mx-auto px-3 py-[10px] gap-3 bg-white'
                : desktop
                  ? 'px-8 pt-7 pb-10 max-w-[1680px] mx-auto gap-8'
                  : 'px-4 pt-4 pb-[calc(96px+env(safe-area-inset-bottom))] gap-8'
            } ${contentClassName}`}
          >
            {!printMode && (desktop || !hideMobilePageHeader) && (
              <div className="w-full min-w-0 min-h-[70px] flex flex-row flex-wrap justify-between items-center gap-4 relative z-[4]">
                {!hidePageHeading && (
                  <div className="flex-1 min-w-0 flex flex-col items-stretch gap-2">
                    <div className="w-full min-w-0 flex flex-row items-start gap-[10px]">
                      {backHref && (
                        <button
                          type="button"
                          onClick={() => go(backHref)}
                          aria-label={t('العودة')}
                          className={`w-9 h-9 rounded-[11px] flex items-center justify-center border shrink-0 cursor-pointer ${
                            dark ? 'bg-[#172235]/80 border-[#35445A]' : 'bg-white/75 border-white/90'
                          }`}
                        >
                          <Icon name="arrow-right" size={18} color="#0037B0" />
                        </button>
                      )}
                      <h1
                        className={`max-w-full shrink min-w-0 font-bold text-[22px] leading-[30px] sm:text-[28px] sm:leading-[38px] text-start m-0 ${
                          dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'
                        }`}
                      >
                        {translateTitle ? t(title) : title}
                      </h1>
                    </div>
                    {subtitle && (
                      <p className={`w-full min-w-0 text-[13px] leading-[21px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#5D6779]'}`}>
                        {t(subtitle)}
                      </p>
                    )}
                  </div>
                )}

                {desktop && (
                  <div className="max-w-full flex flex-row flex-wrap items-center gap-[11px]">
                    <InstallAppButton variant="button" />
                    <ThemeToggleButton />
                    <button
                      type="button"
                      onClick={() => go(routePaths.patients)}
                      className={`w-[245px] max-w-full min-w-0 min-h-[44px] flex flex-row items-center gap-[9px] px-3 rounded-[11px] border cursor-pointer ${
                        dark
                          ? 'bg-[#172235]/80 border-[#35445A]'
                          : 'bg-white/75 border-[rgba(116,118,134,0.35)]'
                      }`}
                    >
                      <Icon name="magnify" size={20} color="#566276" />
                      <span className={`flex-1 text-start text-[12px] ${dark ? 'text-[#AAB8CB]' : 'text-[#778297]'}`}>
                        {t('ابحث عن مريض أو تقييم')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setNotificationsOpen((open) => !open)}
                      aria-label={t('الإشعارات')}
                      className={`w-[43px] h-[43px] rounded-[11px] flex items-center justify-center border relative cursor-pointer ${
                        dark ? 'bg-[#172235]/80 border-[#35445A]' : 'bg-white/80 border-white/90'
                      }`}
                    >
                      <Icon name="bell-outline" size={20} color={dark ? '#F1F5F9' : '#0F172A'} />
                      <span
                        className={`absolute -top-1 -left-1 w-[18px] h-[18px] flex items-center justify-center rounded-full bg-[#2563EB] border-2 text-white font-medium text-[8px] ${
                          dark ? 'border-[#0B1220]' : 'border-[#F7F9FF]'
                        }`}
                      >
                        3
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => go(routePaths.settings)}
                      className={`max-w-full min-w-0 flex flex-row items-center gap-2 px-2 py-1 rounded-[18px] cursor-pointer ${
                        dark ? 'bg-[#172235]/60' : 'bg-white/55'
                      }`}
                    >
                      <div className={`w-[37px] h-[37px] rounded-[14px] flex items-center justify-center ${dark ? 'bg-[#1D2D45]' : 'bg-[#E8F0FF]'}`}>
                        <Icon name="account" size={21} color="#0037B0" />
                      </div>
                      <div className="min-w-0 flex flex-col items-start">
                        <span className={`max-w-full font-semibold text-[11px] leading-[16px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                          {t('مستخدم العرض')}
                        </span>
                        <span className={`max-w-full text-[9px] leading-[14px] ${dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'}`}>
                          {t('حساب تجريبي · غير موصول')}
                        </span>
                      </div>
                      <Icon name="chevron-down" size={18} color="#687488" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {!printMode && desktop && notificationsOpen && <NoticePopover />}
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

function AmbientCanvas() {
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
      className={`w-[272px] shrink-0 px-6 pt-[26px] pb-[22px] flex flex-col justify-between backdrop-blur-md border-e ${
        dark
          ? 'bg-[#172235]/80 border-[#35445A] shadow-[0_3px_18px_rgba(0,0,0,0.2)]'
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
      <SidebarFooter navigate={navigate} />
    </aside>
  );
}

function SidebarFooter({ navigate }: { navigate: (href: string) => void }) {
  const { t, locale, dark } = useTranslation();
  const activeLang = locale.toUpperCase();
  const IS_API_MODE = APP_MODE === 'api';
  return (
    <div className={`pt-[19px] border-t flex flex-col gap-4 ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.4)]'}`}>
      {IS_API_MODE ? (
        <div
          className={`p-[13px] rounded-[15px] border flex flex-col gap-2 ${
            dark ? 'bg-[#202D42]/85 border-[#35445A]' : 'bg-[rgba(238,244,253,0.8)] border-white/95'
          }`}
        >
          <div className="flex flex-row items-center gap-[7px]">
            <Icon name="shield-check-outline" size={18} color="#0037B0" />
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
          <Icon name="shield-check-outline" size={18} color="#0037B0" />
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
            return (
              <button
                type="button"
                key={lang}
                onClick={() => !selected && navigate(routePaths.settings)}
                className={`font-mono-code text-[10px] px-[5px] py-1 rounded-[5px] cursor-pointer ${
                  selected ? 'bg-[#0037B0] text-white' : dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'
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
        <span role="alert" className="text-[10px] text-[#B91C1C]">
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
        active ? 'shadow-[0_4px_10px_rgba(37,99,235,0.2)]' : 'hover:bg-black/5'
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

function MobileBar({
  onMenu,
  onSearch,
  onNotifications,
  onProfile,
}: {
  onMenu: () => void;
  onSearch: () => void;
  onNotifications: () => void;
  onProfile: () => void;
}) {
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
      <div dir="ltr" className="flex flex-row gap-[5px] sm:gap-2 shrink-0">
        <InstallAppButton variant="compact" />
        <ThemeToggleButton compact />
        <button
          type="button"
          onClick={onSearch}
          aria-label={t('البحث عن مريض')}
          className={`w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[11px] border flex items-center justify-center cursor-pointer ${
            dark ? 'bg-[#202D42] border-[#35445A]' : 'bg-white/80 border-white/92'
          }`}
        >
          <Icon name="magnify" size={20} color={dark ? '#F1F5F9' : '#0F172A'} />
        </button>
        <button
          type="button"
          onClick={onNotifications}
          aria-label={t('الإشعارات')}
          className={`w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[11px] border flex items-center justify-center relative cursor-pointer ${
            dark ? 'bg-[#202D42] border-[#35445A]' : 'bg-white/80 border-white/92'
          }`}
        >
          <Icon name="bell-outline" size={20} color={dark ? '#F1F5F9' : '#0F172A'} />
          <span
            className={`absolute -top-1 -left-1 w-[18px] h-[18px] flex items-center justify-center rounded-full bg-[#2563EB] border-2 text-white font-medium text-[8px] ${
              dark ? 'border-[#0B1220]' : 'border-[#F7F9FF]'
            }`}
          >
            3
          </span>
        </button>
        <button
          type="button"
          onClick={onProfile}
          aria-label={t('الملف المهني')}
          className={`w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[11px] border flex items-center justify-center cursor-pointer ${
            dark ? 'bg-[#202D42] border-[#35445A]' : 'bg-white/80 border-white/92'
          }`}
        >
          <Icon name="account" size={20} color={dark ? '#F1F5F9' : '#0F172A'} />
        </button>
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
      </div>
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
            className="flex-1 flex flex-col items-center gap-[2px] cursor-pointer"
          >
            <span
              className={`w-[45px] h-[30px] rounded-[13px] flex items-center justify-center ${
                active ? (dark ? 'bg-[#1D2D45]' : 'bg-[#E7F2FF]') : ''
              }`}
            >
              <Icon name={item.icon as IconName} size={20} color={active ? '#0037B0' : '#69768B'} />
            </span>
            <span
              className={`font-medium text-[9px] truncate max-w-full ${
                active ? 'text-[#0037B0]' : dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'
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
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-[#0F172A]/30" onClick={onClose} aria-label={t('إغلاق القائمة')} />
      <aside
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className={`fixed top-0 right-0 bottom-0 w-[min(340px,84vw)] px-5 pt-[19px] pb-5 border-r flex flex-col z-40 shadow-[-6px_0_26px_rgba(15,23,42,0.16)] ${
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
        <div className="mt-auto">
          <SidebarFooter
            navigate={(href) => {
              onClose();
              navigate(href);
            }}
          />
        </div>
      </aside>
    </div>
  );
}

function NoticePopover() {
  const { t, dark } = useTranslation();
  const IS_API_MODE = APP_MODE === 'api';
  if (IS_API_MODE) {
    // Experimental-data elimination: the fake demo notifications (ASM-2026-104
    // draft, PAT-002 reminder) never render in API mode. No notifications
    // system exists in the backend yet — the popover is honestly empty.
    return (
      <div
        className={`absolute top-[64px] end-3 sm:end-4 z-40 w-[290px] max-w-[calc(100vw-24px)] p-[14px] rounded-[14px] border flex flex-col gap-2 shadow-[0_8px_16px_rgba(15,23,42,0.12)] ${
          dark ? 'bg-[#172235] border-[#35445A]' : 'bg-white/97 border-[#C4C5D7]'
        }`}
      >
        <span className={`font-semibold text-[12px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('الإشعارات')}
        </span>
        <span className={`text-[11px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#566276]'}`}>
          {t('التنبيهات غير متوفرة حالياً في هذا الإصدار.')}
        </span>
      </div>
    );
  }
  return (
    <div
      className={`absolute top-[64px] end-3 sm:end-4 z-40 w-[290px] max-w-[calc(100vw-24px)] p-[14px] rounded-[14px] border flex flex-col gap-2 shadow-[0_8px_16px_rgba(15,23,42,0.12)] ${
        dark ? 'bg-[#172235] border-[#35445A]' : 'bg-white/97 border-[#C4C5D7]'
      }`}
    >
      <span className={`font-semibold text-[12px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t('تنبيهات عرض تجريبية · 3')}
      </span>
      <span className={`text-[11px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#566276]'}`}>
        {t('تم حفظ مسودة العرض · ASM-2026-104')}
      </span>
      <span className={`text-[11px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#566276]'}`}>
        {t('تذكير بمراجعة ملف تجريبي · PAT-002')}
      </span>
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
    <section className={`w-full min-w-0 flex flex-col gap-4 ${className}`}>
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
      className={`w-full min-w-0 rounded-[24px] border backdrop-blur-md ${
        dark
          ? 'border-[#35445A] bg-[#172235]/80 shadow-[0_7px_16px_rgba(0,0,0,0.28)]'
          : 'border-white/92 bg-white/76 shadow-[0_7px_16px_rgba(15,23,42,0.055)]'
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
      <Icon name="information-outline" size={17} color="#0037B0" />
      <span className={`flex-1 min-w-0 text-start font-medium text-[11px] leading-[19px] ${dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'}`}>
        {typeof children === 'string' ? t(children) : children}
      </span>
    </div>
  );
}
