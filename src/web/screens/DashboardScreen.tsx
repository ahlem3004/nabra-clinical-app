import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ar } from '../../localization/ar';
import { DEFAULT_PATIENT_ID, routePaths } from '../../navigation/routes';
import { newAssessmentTarget } from '../state/uiFeedback';
import { APP_MODE } from '../state/appMode';
import { dashboardStats, demoAssessments, demoPatients, workflowCounts } from '../../services/demoDashboardData';
import type { DemoAssessment, DemoPatient } from '../../types/dashboard';
import { BrandMark } from '../components/BrandMark';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { GlassCard } from '../components/GlassCard';
import { Icon, type IconName } from '../components/Icon';
import { InstallAppButton } from '../components/InstallAppButton';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { formatLongDate, useTranslation, useWindowWidth } from '../components/LocaleHelpers';
import { MetricCard } from '../components/MetricCard';
import { useAuthOptional } from '../state/AuthStore';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import {
  deriveDashboardStats,
  deriveWorkflowCounts,
  toRecentAssessments,
  toRecentPatients,
  type WorkflowCount,
} from '../state/dashboardMetrics';

type NavItem = { label: string; icon: IconName };

const NAV_ITEMS: NavItem[] = [
  { label: ar.dashboard, icon: 'view-dashboard-outline' },
  { label: ar.patients, icon: 'account-multiple-outline' },
  { label: ar.assessments, icon: 'clipboard-text-outline' },
  { label: ar.voiceAnalysis, icon: 'waveform' },
  { label: ar.reports, icon: 'folder-multiple-outline' },
  { label: ar.therapy, icon: 'trending-up' },
  { label: ar.settings, icon: 'cog-outline' },
];

export function DashboardScreen() {
  const width = useWindowWidth();
  const navigateRouter = useNavigate();
  const { createAssessment, preferences } = useDemoClinicalStore();
  const { t, dark, isRtl } = useTranslation();

  const desktop = width >= 1200;
  const tablet = width >= 768;
  const wide = width >= 1200;
  const compact = width < 520;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedNav, setSelectedNav] = useState<string>(ar.dashboard);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  // Frontend-audit fix: the dashboard "new assessment" quick action used to
  // fire-and-forget an assessment creation for the DEMO patient id (PAT-001)
  // — guaranteed to fail silently in API mode (not a real backend patient)
  // and duplicated demo assessments on double-clicks. The routing decision
  // lives in newAssessmentTarget (unit-tested); failures surface via the
  // existing notice banner.
  const IS_API_MODE = APP_MODE === 'api';
  const creatingAssessment = useRef(false);
  // Real store lists (API mode) — the store loads them from PostgreSQL and
  // refreshes on mount; an empty clinic yields honest zeros and empty lists.
  const storePatients = useDemoClinicalStore().patients;
  const storeAssessments = useDemoClinicalStore().assessments;

  // Static-data elimination (S1): in API mode EVERY dashboard value derives
  // from the real backend lists via dashboardMetrics.ts; the demo module is
  // rendered ONLY in demo mode (classification D).
  const realPatients = useMemo(
    () => (IS_API_MODE ? toRecentPatients(storePatients, storeAssessments) : demoPatients),
    [IS_API_MODE, storePatients, storeAssessments],
  );
  const realAssessments = useMemo(
    () => (IS_API_MODE ? toRecentAssessments(storeAssessments) : demoAssessments),
    [IS_API_MODE, storeAssessments],
  );
  const stats = useMemo(
    () =>
      IS_API_MODE
        ? deriveDashboardStats(storePatients, storeAssessments)
        : dashboardStats,
    [IS_API_MODE, storePatients, storeAssessments],
  );
  const workflow = useMemo<WorkflowCount[]>(
    () => (IS_API_MODE ? deriveWorkflowCounts(storeAssessments) : [...workflowCounts]),
    [IS_API_MODE, storeAssessments],
  );

  const filteredPatients = useMemo(
    () =>
      realPatients.filter((patient) => {
        const target = `${patient.id} ${patient.displayName}`.toLowerCase();
        return target.includes(query.trim().toLowerCase());
      }),
    [realPatients, query],
  );

  const filteredAssessments = useMemo(
    () =>
      realAssessments.filter((assessment) =>
        `${assessment.id} ${assessment.patientId}`.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [realAssessments, query],
  );

  const announce = (message: string) => {
    setNotice(message);
    setDrawerOpen(false);
    setNotificationsOpen(false);
    setProfileOpen(false);
    setTimeout(() => setNotice(''), 3200);
  };

  const navigate = (href: string) => {
    setDrawerOpen(false);
    navigateRouter(href);
  };

  const handleDashboardAction = (message: string) =>
    message.startsWith('/') ? navigate(message) : announce(message);

  const onSelectNav = (label: string) => {
    setSelectedNav(label);
    setDrawerOpen(false);
    // Experimental-data elimination: the assessment/results/report deep links
    // default to the DEMO_ASSESSMENT_ID — never navigable in API mode (no
    // cross-patient lists exist yet). API mode routes to the patients
    // directory, where every real record is reachable. Demo keeps its links.
    // Navigation targets are REAL pages in both modes: the assessments list
    // and the audio-analysis landing exist as routes; reports live inside
    // each assessment's workspace/results. No more /patients workaround and
    // no more demo-id deep links (ASM-2026-104) from the API-mode chrome.
    const crossRecordTarget = IS_API_MODE ? routePaths.assessmentsList : null;
    const routes: Record<string, string> = {
      [ar.dashboard]: routePaths.dashboard,
      [ar.patients]: routePaths.patients,
      [ar.assessments]: routePaths.assessmentsList,
      [ar.voiceAnalysis]: routePaths.audioAnalysis,
      [ar.reports]: crossRecordTarget ?? routePaths.report(),
      [ar.therapy]: routePaths.therapy,
      [ar.settings]: routePaths.settings,
    };
    navigate(routes[label] ?? routePaths.dashboard);
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`min-h-screen w-full min-w-0 flex flex-col relative ${dark ? 'bg-[#0B1220]' : 'bg-[#F7F9FF]'}`}
    >
      {!dark && <Atmosphere />}

      <div className={`flex-1 w-full min-w-0 flex ${desktop ? 'flex-row' : 'flex-col'} relative z-10`}>
        {desktop && <Sidebar selected={selectedNav} onSelect={onSelectNav} onAction={handleDashboardAction} />}

        <div className="flex-1 w-full min-w-0 flex flex-col">
          {!desktop && (
            <MobileTopBar
              compact={compact}
              onMenu={() => setDrawerOpen(true)}
              onSearch={() => setSearchOpen((open) => !open)}
              onNotifications={() => {
                setNotificationsOpen((open) => !open);
                setProfileOpen(false);
              }}
              onProfile={() => {
                setProfileOpen((open) => !open);
                setNotificationsOpen(false);
              }}
              onAction={handleDashboardAction}
              notificationsOpen={notificationsOpen}
              profileOpen={profileOpen}
            />
          )}

          <main
            className={`w-full min-w-0 flex flex-col ${
              desktop
                ? 'px-8 pt-7 pb-9 max-w-[1680px] mx-auto gap-8'
                : 'px-3 pt-2 pb-[calc(96px+env(safe-area-inset-bottom))] gap-[22px]'
            }`}
          >
            <DashboardHeader
              desktop={desktop}
              compact={compact}
              searchOpen={searchOpen}
              query={query}
              onQuery={setQuery}
              onNotifications={() => {
                setNotificationsOpen((open) => !open);
                setProfileOpen(false);
              }}
              onProfile={() => {
                setProfileOpen((open) => !open);
                setNotificationsOpen(false);
              }}
              onAction={handleDashboardAction}
              notificationsOpen={notificationsOpen}
              profileOpen={profileOpen}
            />

            {notice ? <NoticeBanner message={notice} onDismiss={() => setNotice('')} /> : null}

            <div className="w-full min-w-0 grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3">
              {stats.map((stat) => (
                <MetricCard key={stat.label} stat={stat} compact={compact} />
              ))}
            </div>

            <QuickActions
              desktop={tablet}
              compact={compact}
              onAction={(target) => {
                if (target !== 'NEW_ASSESSMENT') {
                  navigate(target);
                  return;
                }
                if (newAssessmentTarget(IS_API_MODE ? 'api' : 'demo') === 'patients') {
                  // API mode: assessments require a real patient — route to
                  // the patients list instead of sending a demo id.
                  navigate(routePaths.patients);
                  return;
                }
                if (creatingAssessment.current) return; // duplicate-submit guard
                creatingAssessment.current = true;
                void (async () => {
                  try {
                    const record = await createAssessment(DEFAULT_PATIENT_ID);
                    navigate(routePaths.assessment(record.id));
                  } catch {
                    setNotice('تعذر إنشاء التقييم — تحقق من الاتصال وأعد المحاولة.');
                  } finally {
                    creatingAssessment.current = false;
                  }
                })();
              }}
            />

            <div className={`w-full min-w-0 flex ${wide ? 'flex-row items-start gap-5' : 'flex-col gap-[18px]'}`}>
              <div className={`flex flex-col gap-[18px] ${wide ? 'flex-[2.1] min-w-0' : ''}`}>
                <RecentPatients
                  patients={filteredPatients}
                  desktop={wide}
                  compact={compact}
                  onAction={(href) => (href.startsWith('/') ? navigate(href) : navigate(routePaths.patient(href)))}
                />
                <RecentAssessments
                  assessments={filteredAssessments}
                  desktop={wide}
                  compact={compact}
                  onAction={(href) => navigate(href)}
                />
              </div>
              <div className={`flex flex-col gap-[18px] ${wide ? 'flex-[0.95] min-w-[280px]' : ''}`}>
                <WorkflowOverview compact={compact} counts={workflow} />
                <PrivacyReminder compact={compact} />
              </div>
            </div>

            {!IS_API_MODE && (
              <p className={`text-center text-[10px] -mt-3 m-0 ${dark ? 'text-[#AAB8CB]' : 'text-[#778297]'}`}>
                {t('بيانات العرض فقط · لا تمثل سجلات مرضى حقيقية')}
              </p>
            )}
          </main>
        </div>
      </div>

      {!desktop && <BottomNavigation selected={selectedNav} onSelect={onSelectNav} />}
      {drawerOpen && (
        <DrawerOverlay
          selected={selectedNav}
          onClose={() => setDrawerOpen(false)}
          onSelect={onSelectNav}
          onAction={handleDashboardAction}
          locale={preferences.locale}
        />
      )}
    </div>
  );
}

function Atmosphere() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      style={{ background: 'linear-gradient(225deg, #E7F2FF 0%, #F7F9FF 50%, #EEF4FD 100%)' }}
    >
      <div
        className="absolute w-[120%] h-[165px] -top-[100px] -left-[40px] bg-[rgba(56,189,248,0.10)] rounded-[140px]"
        style={{ transform: 'rotate(-7deg)' }}
      />
      <div
        className="absolute w-[120%] h-[155px] bottom-[60px] -right-[90px] bg-[rgba(37,99,235,0.055)] rounded-[160px]"
        style={{ transform: 'rotate(-9deg)' }}
      />
      <div className="absolute w-[270px] h-[270px] top-[50px] -right-[125px] rounded-[140px] bg-[rgba(56,189,248,0.055)]" />
      <div className="absolute w-[250px] h-[250px] top-[42%] -left-[150px] rounded-[150px] bg-[rgba(37,99,235,0.035)]" />
    </div>
  );
}

function Sidebar({
  selected,
  onSelect,
  onAction,
}: {
  selected: string;
  onSelect: (label: string) => void;
  onAction: (message: string) => void;
}) {
  const { locale, dark } = useTranslation();
  return (
    <aside
      className={`w-[272px] shrink-0 px-6 pt-[27px] pb-6 flex flex-col justify-between backdrop-blur-md border-e ${
        dark
          ? 'bg-[#172235]/80 border-[#35445A] shadow-[0_4px_18px_rgba(0,0,0,0.2)]'
          : 'bg-white/73 border-white/90 shadow-[0_4px_18px_rgba(15,23,42,0.05)]'
      }`}
    >
      <div>
        <div className="flex flex-row items-center justify-between px-[6px] mb-[34px]">
          <BrandMark />
          <span
            className={`rounded-full px-[9px] py-1 font-medium text-[11px] leading-[15px] ${
              dark ? 'bg-[#1D2D45] text-[#93C5FD]' : 'bg-[#E7F2FF] text-[#0037B0]'
            }`}
          >
            {locale.toUpperCase()}
          </span>
        </div>
        <nav className="flex flex-col gap-[5px]">
          {NAV_ITEMS.map((item) => (
            <NavigationRow key={item.label} item={item} active={selected === item.label} onPress={() => onSelect(item.label)} />
          ))}
        </nav>
      </div>
      <SidebarFooter onAction={onAction} />
    </aside>
  );
}

function SidebarFooter({ onAction }: { onAction: (message: string) => void }) {
  const { t, locale, dark } = useTranslation();
  const activeLanguage = locale.toUpperCase();
  const IS_API_MODE = APP_MODE === 'api';
  return (
    <div className={`pt-5 border-t flex flex-col gap-[18px] ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.4)]'}`}>
      {!IS_API_MODE && (
      <div
        className={`p-[14px] rounded-[14px] border flex flex-col gap-2 ${
          dark ? 'bg-[#202D42]/85 border-[#35445A]' : 'bg-[rgba(238,244,253,0.8)] border-white/95'
        }`}
      >
        <div className="flex flex-row items-center gap-2">
          <Icon name="shield-check-outline" size={18} color="#0037B0" />
          <span className={`font-semibold text-[12px] leading-[17px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('بيئة عرض تجريبية')}
          </span>
        </div>
        <p className={`text-[11px] leading-[18px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
          {t('بيانات عرض مجهولة فقط؛ لا توجد قاعدة بيانات أو تخزين آمن في هذا النموذج.')}
        </p>
      </div>
      )}
      <div className="flex flex-row items-center justify-between px-[5px]">
        <span className={`font-medium text-[11px] ${dark ? 'text-[#C0CAD8]' : 'text-[#677388]'}`}>{t('اللغة المفعلة')}</span>
        <div className="flex flex-row gap-1">
          {['AR', 'FR', 'EN'].map((lang) => {
            const active = lang === activeLanguage;
            return (
              <button
                type="button"
                key={lang}
                onClick={() => !active && onAction(routePaths.settings)}
                className={`px-[7px] py-1 rounded-[5px] cursor-pointer ${active ? 'bg-[#0037B0]' : ''}`}
              >
                <span className={`font-mono-code text-[10px] ${active ? 'text-white' : dark ? 'text-[#C0CAD8]' : 'text-[#6C778A]'}`}>
                  {lang}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <InstallAppButton variant="sidebar" />
    </div>
  );
}

function NavigationRow({
  item,
  active,
  onPress,
  mobile = false,
}: {
  item: NavItem;
  active: boolean;
  onPress: () => void;
  mobile?: boolean;
}) {
  const { t, dark } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t(item.label)}
      onClick={onPress}
      className={`w-full ${mobile ? 'min-h-[49px]' : 'min-h-[48px]'} px-[14px] rounded-[11px] overflow-hidden relative flex flex-row items-center gap-[14px] cursor-pointer transition-all active:scale-[0.985] ${
        active ? 'shadow-[0_5px_9px_rgba(37,99,235,0.2)]' : 'hover:bg-black/5'
      }`}
      style={active ? { background: 'linear-gradient(270deg, #0037B0 0%, #2563EB 100%)' } : undefined}
    >
      <Icon name={item.icon} size={21} color={active ? '#FFFFFF' : dark ? '#CBD5E1' : '#566276'} />
      <span className={`flex-1 text-start font-medium text-[14px] leading-[20px] ${active ? 'text-white' : dark ? 'text-[#CBD5E1]' : 'text-[#566276]'}`}>
        {t(item.label)}
      </span>
      {active && <span className="w-[3px] h-[22px] rounded bg-white/88" />}
    </button>
  );
}

function DashboardHeader({
  desktop,
  compact,
  searchOpen,
  query,
  onQuery,
  onNotifications,
  onProfile,
  onAction,
  notificationsOpen,
  profileOpen,
}: {
  desktop: boolean;
  compact: boolean;
  searchOpen: boolean;
  query: string;
  onQuery: (value: string) => void;
  onNotifications: () => void;
  onProfile: () => void;
  onAction: (message: string) => void;
  notificationsOpen: boolean;
  profileOpen: boolean;
}) {
  const { t, locale, dark } = useTranslation();
  const IS_API_MODE = APP_MODE === 'api';
  const auth = useAuthOptional();
  const session = auth?.session ?? null;
  const sessionDisplayName = session
    ? [session.firstName, session.lastName].filter(Boolean).join(' ') || session.email
    : null;
  return (
    <div
      className={`w-full min-w-0 flex justify-between gap-5 ${
        desktop ? 'flex-row flex-wrap items-center min-h-[72px]' : 'flex-col items-start gap-3 min-h-0'
      }`}
    >
      <div className="flex flex-col gap-[5px] flex-1">
        <div className="max-w-full flex flex-row items-center gap-[10px] flex-wrap">
          <h1
            className={`font-bold text-start m-0 ${
              compact ? 'text-[27px] leading-[35px]' : 'text-[34px] leading-[44px]'
            } ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}
          >
            {t(ar.welcome)}
          </h1>
          <span
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            className={`rounded-full px-3 py-[6px] border font-medium text-[11px] leading-[16px] ${
              dark ? 'bg-[#1D2D45] border-[#35445A] text-[#93C5FD]' : 'bg-white/75 border-white/95 text-[#0037B0]'
            }`}
          >
            {formatLongDate(new Date(), locale)}
          </span>
          {!IS_API_MODE && (
            <span className="bg-[rgba(37,99,235,0.08)] rounded-full px-[9px] py-[5px] font-medium text-[10px] leading-[15px] text-[#0037B0]">
              {t('بيانات تجريبية')}
            </span>
          )}
        </div>
        <p className={`text-[15px] leading-[23px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#5D6779]'}`}>
          {t(ar.overview)}
        </p>
      </div>

      {desktop && (
        <div className="max-w-full flex flex-row flex-wrap items-center gap-3">
          <InstallAppButton variant="button" />
          <ThemeToggleButton />
          <SearchBox value={query} onChange={onQuery} compact={false} />
          <div className="relative z-20">
            <IconButton label={t('الإشعارات')} icon="bell-outline" onPress={onNotifications} />
            {notificationsOpen && <NotificationPopover />}
          </div>
          <div className="relative z-20">
            <button
              type="button"
              onClick={onProfile}
              className={`flex flex-row items-center gap-[9px] px-2 py-1 rounded-[12px] cursor-pointer ${
                dark ? 'bg-[#172235]/60' : 'bg-white/40'
              }`}
            >
              <Avatar />
              <div className="flex flex-col items-end gap-[1px]">
                <span className={`font-semibold text-[12px] leading-[17px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {sessionDisplayName ?? t('مستخدم العرض')}
                </span>
                <span className={`text-[10px] leading-[15px] ${dark ? 'text-[#C0CAD8]' : 'text-[#6C778B]'}`}>
                  {sessionDisplayName ? t('حساب الأخصائي') : t('وضع العرض التجريبي')}
                </span>
              </div>
              <Icon name="chevron-down" size={18} color="#657084" />
            </button>
            {profileOpen && <ProfilePopover onAction={onAction} />}
          </div>
        </div>
      )}
      {!desktop && searchOpen && <SearchBox value={query} onChange={onQuery} compact={compact} />}
    </div>
  );
}

function MobileTopBar({
  compact,
  onMenu,
  onSearch,
  onNotifications,
  onProfile,
  onAction,
  notificationsOpen,
  profileOpen,
}: {
  compact: boolean;
  onMenu: () => void;
  onSearch: () => void;
  onNotifications: () => void;
  onProfile: () => void;
  onAction: (message: string) => void;
  notificationsOpen: boolean;
  profileOpen: boolean;
}) {
  const { t, dark } = useTranslation();
  return (
    <header
      dir="ltr"
      className={`sticky top-0 w-full min-w-0 ${compact ? 'h-[60px]' : 'h-[66px]'} px-3 sm:px-4 flex flex-row items-center justify-between border-b backdrop-blur-md z-30 ${
        dark ? 'bg-[#172235]/90 border-[#35445A]' : 'bg-white/90 border-white/90'
      }`}
    >
      <div dir="ltr" className="flex flex-row items-center gap-[9px] shrink-0">
        <BrandMark compact />
        <span className={`font-semibold text-[16px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('نَبْرَة')}</span>
      </div>
      <div dir="ltr" className="flex flex-row items-center gap-[7px] shrink-0">
        <InstallAppButton variant="compact" />
        <ThemeToggleButton compact />
        <IconButton label={t('بحث')} icon="magnify" onPress={onSearch} />
        <div className="relative z-20">
          <IconButton label={t('الإشعارات')} icon="bell-outline" onPress={onNotifications} badge="3" />
          {notificationsOpen && <NotificationPopover mobile />}
        </div>
        <div className="relative z-20">
          <button type="button" onClick={onProfile} className="p-[3px] cursor-pointer">
            <Avatar small />
          </button>
          {profileOpen && <ProfilePopover mobile onAction={onAction} />}
        </div>
        <IconButton label={t('فتح القائمة')} icon="menu" onPress={onMenu} />
      </div>
    </header>
  );
}

function SearchBox({ value, onChange, compact }: { value: string; onChange: (value: string) => void; compact: boolean }) {
  const { t, dark, isRtl } = useTranslation();
  return (
    <div
      className={`${compact ? 'w-full h-[46px]' : 'w-[250px]'} max-w-full min-w-0 min-h-[46px] flex flex-row items-center gap-[9px] px-3 rounded-[11px] border ${
        dark ? 'bg-[#172235]/85 border-[#35445A]' : 'bg-white/75 border-[rgba(116,118,134,0.35)]'
      }`}
    >
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('ابحث برمز المريض...')}
        aria-label={t('البحث عن مريض أو تقييم')}
        autoCapitalize="none"
        className={`flex-1 min-w-0 p-0 bg-transparent border-0 outline-none text-[13px] ${
          isRtl ? 'text-right' : 'text-left'
        } ${dark ? 'text-[#F1F5F9] placeholder:text-[#91A0B4]' : 'text-[#0F172A] placeholder:text-[#778297]'}`}
      />
      <Icon name="magnify" size={21} color="#566276" />
      {value.length > 0 && (
        <button type="button" onClick={() => onChange('')} className="cursor-pointer">
          <Icon name="close-circle" size={17} color="#8490A3" />
        </button>
      )}
    </div>
  );
}

function IconButton({ label, icon, onPress, badge }: { label: string; icon: IconName; onPress: () => void; badge?: string }) {
  const { dark } = useTranslation();
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onPress}
      className={`w-[44px] h-[44px] rounded-[11px] border flex items-center justify-center relative cursor-pointer transition-transform active:scale-[0.985] ${
        dark
          ? 'bg-[#172235]/80 border-[#35445A] shadow-[0_2px_7px_rgba(0,0,0,0.2)]'
          : 'bg-white/77 border-white/95 shadow-[0_2px_7px_rgba(15,23,42,0.04)]'
      }`}
    >
      <Icon name={icon} size={21} color={dark ? '#F1F5F9' : '#0F172A'} />
      {badge && (
        <span
          className={`absolute -top-[5px] -left-[5px] min-w-[19px] h-[19px] rounded-full px-1 bg-[#2563EB] flex items-center justify-center border-2 text-white font-medium text-[9px] leading-[12px] ${
            dark ? 'border-[#0B1220]' : 'border-[#F7F9FF]'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function Avatar({ small = false }: { small?: boolean }) {
  const { dark } = useTranslation();
  return (
    <div
      className={`${
        small ? 'w-9 h-9 rounded-[13px]' : 'w-[42px] h-[42px] rounded-[15px]'
      } border flex items-center justify-center ${
        dark ? 'bg-[#1D2D45] border-[#35445A]' : 'bg-[#E8F0FF] border-white/90'
      }`}
    >
      <Icon name="account" size={small ? 20 : 22} color="#0037B0" />
    </div>
  );
}

function NotificationPopover({ mobile = false }: { mobile?: boolean }) {
  const { t, dark } = useTranslation();
  const IS_API_MODE = APP_MODE === 'api';
  if (IS_API_MODE) {
    // Static-data elimination (S2): the fake demo notifications (ASM-2026-104,
    // PAT-002 reminders) never render in API mode — no notifications system
    // exists in the backend yet (documented missing capability).
    return (
      <div
        className={`absolute top-[52px] ${mobile ? '-right-[62px] w-[min(275px,calc(100vw-56px))]' : 'right-0 w-[282px]'} rounded-[16px] p-[14px] border z-30 shadow-[0_10px_22px_rgba(15,23,42,0.12)] ${
          dark ? 'bg-[#172235] border-[#35445A]' : 'bg-white/97 border-[rgba(196,197,215,0.45)]'
        }`}
      >
        <div className={`flex flex-row justify-between items-center pb-[10px] border-b ${dark ? 'border-[#35445A]' : 'border-[#E8EDF4]'}`}>
          <span className={`font-semibold text-[14px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('التنبيهات')}</span>
          <span className="text-[#0037B0] font-medium text-[11px]">0</span>
        </div>
        <span className={`block pt-[11px] text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
          {t('التنبيهات غير متوفرة حالياً في هذا الإصدار. ستظهر هنا متابعة المهام والتذكيرات عند توفرها.')}
        </span>
      </div>
    );
  }
  return (
    <div
      className={`absolute top-[52px] ${mobile ? '-right-[62px] w-[min(275px,calc(100vw-56px))]' : 'right-0 w-[282px]'} rounded-[16px] p-[14px] border z-30 shadow-[0_10px_22px_rgba(15,23,42,0.12)] ${
        dark ? 'bg-[#172235] border-[#35445A]' : 'bg-white/97 border-[rgba(196,197,215,0.45)]'
      }`}
    >
      <div className={`flex flex-row justify-between items-center pb-[10px] border-b ${dark ? 'border-[#35445A]' : 'border-[#E8EDF4]'}`}>
        <span className={`font-semibold text-[14px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('تنبيهات عرض تجريبية')}</span>
        <span className="text-[#0037B0] font-medium text-[11px]">{t('3 تجريبية')}</span>
      </div>
      <div className="flex flex-row items-center gap-[10px] pt-[11px]">
        <div className={`w-8 h-8 rounded-[10px] flex items-center justify-center ${dark ? 'bg-[#202D42]' : 'bg-[#EEF4FD]'}`}>
          <Icon name="content-save-outline" size={17} color="#0037B0" />
        </div>
        <div className="flex-1 flex flex-col items-end">
          <span className={`font-medium text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('تم حفظ مسودة التقييم')}</span>
          <span dir="ltr" className="text-[#69768B] font-mono-code text-[10px]">
            ASM-2026-104
          </span>
        </div>
      </div>
      <div className="flex flex-row items-center gap-[10px] pt-[11px]">
        <div className={`w-8 h-8 rounded-[10px] flex items-center justify-center ${dark ? 'bg-[#202D42]' : 'bg-[#EEF4FD]'}`}>
          <Icon name="account-clock-outline" size={17} color="#B45309" />
        </div>
        <div className="flex-1 flex flex-col items-end">
          <span className={`font-medium text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('تذكير بمراجعة ملف')}</span>
          <span dir="ltr" className="text-[#69768B] font-mono-code text-[10px]">
            PAT-002
          </span>
        </div>
      </div>
    </div>
  );
}

function ProfilePopover({ onAction, mobile = false }: { onAction?: (message: string) => void; mobile?: boolean }) {
  const { t, dark } = useTranslation();
  return (
    <div
      className={`absolute top-[52px] ${mobile ? '-right-[34px] w-[185px]' : 'right-0 w-[190px]'} rounded-[14px] p-[7px] border z-30 shadow-[0_8px_18px_rgba(15,23,42,0.1)] ${
        dark ? 'bg-[#172235] border-[#35445A]' : 'bg-white/98 border-[#E5EAF2]'
      }`}
    >
      <button
        type="button"
        onClick={() => onAction?.(routePaths.settings)}
        className="w-full flex flex-row items-center gap-[9px] px-[9px] py-[10px] cursor-pointer hover:bg-black/5 rounded-lg"
      >
        <Icon name="account-outline" size={18} color="#0037B0" />
        <span className={`font-medium text-[12px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('حسابي والإعدادات')}
        </span>
      </button>
      <button
        type="button"
        onClick={() => onAction?.(routePaths.settings)}
        className="w-full flex flex-row items-center gap-[9px] px-[9px] py-[10px] cursor-pointer hover:bg-black/5 rounded-lg"
      >
        <Icon name="cog-outline" size={18} color="#0037B0" />
        <span className={`font-medium text-[12px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('معلومات الإعدادات')}
        </span>
      </button>
    </div>
  );
}

function QuickActions({ desktop, compact, onAction }: { desktop: boolean; compact: boolean; onAction: (message: string) => void }) {
  const IS_API_MODE = APP_MODE === 'api';
  const { t, dark } = useTranslation();
  const actions: { title: string; description: string; icon: IconName; primary: boolean; message: string }[] = [
    {
      title: 'بدء تقييم سريري',
      description: IS_API_MODE ? 'بدء تقييم جديد يُحفَظ على الخادم' : 'فتح مساحة تقييم تجريبية وتسجيل الملاحظات السريرية',
      icon: 'microphone-outline',
      primary: true,
      message: 'NEW_ASSESSMENT',
    },
    {
      title: 'إضافة مريض جديد',
      description: 'إنشاء ملف عرض محلي جديد',
      icon: 'account-plus-outline',
      primary: false,
      message: routePaths.addPatient,
    },
    {
      title: 'عرض التقارير',
      description: IS_API_MODE ? 'مراجعة تقارير المرضى المحفوظة على الخادم' : 'مراجعة معاينة تقرير سريري تجريبية',
      icon: 'file-chart-outline',
      primary: false,
      // API mode: no cross-patient reports list exists yet — never deep-link
      // the demo assessment id; route to the patients directory instead.
      message: IS_API_MODE ? routePaths.patients : routePaths.report(),
    },
  ];

  return (
    <div className="w-full min-w-0 flex flex-col gap-[13px]">
      <SectionHeading title="الإجراءات السريعة" />
      <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-3 gap-3">
        {actions.map((action) => (
          <button
            type="button"
            key={action.title}
            onClick={() => onAction(action.message)}
            className="min-h-[165px] w-full flex flex-col text-start cursor-pointer transition-all hover:opacity-95 active:scale-[0.985]"
          >
            {action.primary ? (
              <div
                className={`flex-1 w-full rounded-[18px] p-5 flex flex-col justify-between shadow-[0_7px_14px_rgba(37,99,235,0.18)] ${
                  compact ? 'min-h-[136px]' : 'min-h-[164px]'
                }`}
                style={{ background: 'linear-gradient(225deg, #0037B0 0%, #2563EB 100%)' }}
              >
                <div className="flex flex-row items-center justify-between w-full">
                  <div className="w-[42px] h-[42px] rounded-[13px] bg-white/17 border border-white/22 flex items-center justify-center">
                    <Icon name={action.icon} size={22} color="#FFFFFF" />
                  </div>
                  <Icon name="arrow-left" size={19} color="rgba(255,255,255,0.85)" />
                </div>
                <span className="font-semibold text-[17px] leading-[24px] text-white mt-3 text-start">{t(action.title)}</span>
                <span className="text-[12px] leading-[19px] text-white/86 text-start">{t(action.description)}</span>
              </div>
            ) : (
              <GlassCard
                className={`flex-1 w-full !rounded-[18px] ${compact ? 'min-h-[136px]' : 'min-h-[164px]'}`}
                contentClassName={`!p-5 flex flex-col justify-between gap-[9px] h-full ${compact ? 'min-h-[136px]' : 'min-h-[164px]'}`}
              >
                <div className="flex flex-row items-center justify-between w-full">
                  <div className={`w-[42px] h-[42px] rounded-[13px] flex items-center justify-center ${dark ? 'bg-[#1D2D45]' : 'bg-[#EAF1FF]'}`}>
                    <Icon name={action.icon} size={22} color="#0037B0" />
                  </div>
                  <Icon name="arrow-left" size={19} color="#0037B0" />
                </div>
                <span className={`font-semibold text-[17px] leading-[24px] mt-3 text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t(action.title)}
                </span>
                <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
                  {t(action.description)}
                </span>
              </GlassCard>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function SectionHeading({
  title,
  subtitle,
  action,
  onAction,
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
}) {
  const { t, dark } = useTranslation();
  return (
    <div className="w-full min-w-0 flex flex-row flex-wrap items-start justify-between gap-[10px]">
      <div className="flex-1 min-w-0 flex flex-col items-start gap-1">
        <h2 className={`w-full min-w-0 font-semibold text-[21px] leading-[30px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t(title)}
        </h2>
        {subtitle ? (
          <p className={`w-full min-w-0 text-[11px] leading-[18px] text-start m-0 ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
            {t(subtitle)}
          </p>
        ) : null}
      </div>
      {action && (
        <button type="button" onClick={onAction} className="flex flex-row items-center gap-[3px] px-[7px] py-[5px] rounded-[7px] cursor-pointer">
          <span className="text-[#0037B0] font-medium text-[11px] leading-[16px]">{t(action)}</span>
          <Icon name="arrow-left" size={16} color="#0037B0" />
        </button>
      )}
    </div>
  );
}

function RecentPatients({
  patients,
  desktop,
  compact,
  onAction,
}: {
  patients: DemoPatient[];
  desktop: boolean;
  compact: boolean;
  onAction: (message: string) => void;
}) {
  const { t, dark } = useTranslation();
  return (
    <GlassCard className="w-full min-w-0" contentClassName={compact ? '!p-[15px] flex flex-col gap-[13px]' : '!p-[21px] flex flex-col gap-[17px]'}>
      <SectionHeading title="المرضى مؤخراً" subtitle="سجلات عرض مجهولة" action="عرض الكل" onAction={() => onAction(routePaths.patients)} />
      {desktop ? (
        <div
          className={`w-full border rounded-[12px] overflow-hidden ${
            dark ? 'border-[#35445A] bg-[#172235]/50' : 'border-[rgba(196,197,215,0.42)] bg-white/45'
          }`}
        >
          <div
            className={`flex flex-row items-center min-h-[43px] border-b px-3 ${
              dark ? 'bg-[#202D42]/80 border-[#35445A]' : 'bg-[rgba(238,244,253,0.74)] border-[rgba(196,197,215,0.35)]'
            }`}
          >
            <span className={`flex-[1.05] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('رمز المريض')}</span>
            <span className={`flex-[1.4] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('اسم المريض')}</span>
            <span className={`flex-[1.25] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('تاريخ آخر تقييم')}</span>
            <span className={`flex-[1.2] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('حالة الملف')}</span>
            <span className={`flex-[0.8] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('الإجراء')}</span>
          </div>
          {patients.map((patient) => (
            <PatientTableRow key={patient.id} patient={patient} onAction={onAction} />
          ))}
          {patients.length === 0 && <EmptyState />}
        </div>
      ) : (
        <div className="w-full min-w-0 flex flex-col gap-[9px]">
          {patients.map((patient) => (
            <PatientMobileCard key={patient.id} patient={patient} onAction={onAction} />
          ))}
          {patients.length === 0 && <EmptyState />}
        </div>
      )}
    </GlassCard>
  );
}

function PatientTableRow({ patient, onAction }: { patient: DemoPatient; onAction: (message: string) => void }) {
  const { t, dark } = useTranslation();
  const navigate = useNavigate();
  const IS_API_MODE = APP_MODE === 'api';
  const openProfile = () =>
    IS_API_MODE ? navigate(routePaths.patient(patient.id)) : onAction(`ملف ${patient.id} تجريبي ولا يحتوي بيانات سريرية حقيقية.`);
  return (
    <div className={`flex flex-row items-center min-h-[57px] px-3 border-b last:border-b-0 ${dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.24)]'}`}>
      <span dir="ltr" className="flex-[1.05] text-[#0037B0] font-mono-code text-[11px] leading-[16px] text-left">
        {patient.id}
      </span>
      <span className={`flex-[1.4] text-[12px] leading-[19px] text-start truncate ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
        {patient.displayName}
      </span>
      <span dir="ltr" className={`flex-[1.25] font-mono-code text-[10px] leading-[15px] text-left ${dark ? 'text-[#CBD5E1]' : 'text-[#657187]'}`}>
        {patient.lastActivity}
      </span>
      <div className="flex-[1.2]">
        <ClinicalStatusBadge status={patient.status} />
      </div>
      <button
        type="button"
        onClick={openProfile}
        className="flex-[0.8] text-start cursor-pointer"
      >
        <span className="text-[#0037B0] font-semibold text-[11px] leading-[17px]">{t('عرض الملف')}</span>
      </button>
    </div>
  );
}

function PatientMobileCard({ patient, onAction }: { patient: DemoPatient; onAction: (message: string) => void }) {
  const { t, dark } = useTranslation();
  const navigate = useNavigate();
  const IS_API_MODE = APP_MODE === 'api';
  const openProfile = () =>
    IS_API_MODE ? navigate(routePaths.patient(patient.id)) : onAction(`ملف ${patient.id} تجريبي ولا يحتوي بيانات سريرية حقيقية.`);
  return (
    <div
      className={`w-full min-w-0 p-[13px] rounded-[13px] border flex flex-col gap-[10px] ${
        dark ? 'bg-[#202D42]/80 border-[#35445A]' : 'bg-[rgba(238,244,253,0.61)] border-[rgba(196,197,215,0.28)]'
      }`}
    >
      <div className="w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-[6px]">
        <ClinicalStatusBadge status={patient.status} />
        <span dir="ltr" className="text-[#0037B0] font-mono-code text-[11px] leading-[16px]">
          {patient.id}
        </span>
      </div>
      <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {patient.displayName}
      </span>
      <div
        className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-center border-t pt-2 ${
          dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.35)]'
        }`}
      >
        <div className="flex flex-row items-center gap-[6px]">
          <Icon name="calendar-blank-outline" size={15} color="#69768B" />
          <span dir="ltr" className={`font-mono-code text-[10px] leading-[15px] ${dark ? 'text-[#CBD5E1]' : 'text-[#657187]'}`}>
            {patient.lastActivity}
          </span>
        </div>
        <button type="button" onClick={openProfile} className="cursor-pointer">
          <span className="text-[#0037B0] font-semibold text-[11px] leading-[17px]">{t('عرض الملف')}</span>
        </button>
      </div>
    </div>
  );
}

function RecentAssessments({
  assessments,
  desktop,
  compact,
  onAction,
}: {
  assessments: DemoAssessment[];
  desktop: boolean;
  compact: boolean;
  onAction: (message: string) => void;
}) {
  const { t, dark } = useTranslation();
  return (
    <GlassCard className="w-full min-w-0" contentClassName={compact ? '!p-[15px] flex flex-col gap-[13px]' : '!p-[21px] flex flex-col gap-[17px]'}>
      <SectionHeading
        title="التقييمات الأخيرة"
        subtitle="حالة جلسات التقييم السريري دون تشخيص آلي"
        action="سجل التقييمات"
        onAction={() => onAction(routePaths.assessmentsList)}
      />
      {desktop ? (
        <div
          className={`w-full border rounded-[12px] overflow-hidden ${
            dark ? 'border-[#35445A] bg-[#172235]/50' : 'border-[rgba(196,197,215,0.42)] bg-white/45'
          }`}
        >
          <div
            className={`flex flex-row items-center min-h-[43px] border-b px-3 ${
              dark ? 'bg-[#202D42]/80 border-[#35445A]' : 'bg-[rgba(238,244,253,0.74)] border-[rgba(196,197,215,0.35)]'
            }`}
          >
            <span className={`flex-[1.45] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('معرف التقييم')}</span>
            <span className={`flex-[0.9] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('رمز المريض')}</span>
            <span className={`flex-[1.1] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('تاريخ التقييم')}</span>
            <span className={`flex-[1.05] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('الحالة')}</span>
            <span className={`flex-[0.9] font-medium text-[10px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#606B7F]'}`}>{t('الإجراء')}</span>
          </div>
          {assessments.map((assessment) => (
            <AssessmentTableRow key={assessment.id} assessment={assessment} onAction={onAction} />
          ))}
          {assessments.length === 0 && <EmptyState />}
        </div>
      ) : (
        <div className="w-full min-w-0 flex flex-col gap-[9px]">
          {assessments.map((assessment) => (
            <AssessmentMobileCard key={assessment.id} assessment={assessment} onAction={onAction} />
          ))}
          {assessments.length === 0 && <EmptyState />}
        </div>
      )}
    </GlassCard>
  );
}

function AssessmentTableRow({ assessment, onAction }: { assessment: DemoAssessment; onAction: (message: string) => void }) {
  const { t, dark } = useTranslation();
  const navigate = useNavigate();
  const IS_API_MODE = APP_MODE === 'api';
  const openAssessment = () =>
    IS_API_MODE ? navigate(routePaths.assessment(assessment.id)) : onAction(`التقييم ${assessment.id} تجريبي ويحتاج إلى مراجعة الأخصائي.`);
  const { patients } = useDemoClinicalStore();
  const patientCode = (patients.find((p) => p.id === assessment.patientId)?.code) || assessment.patientId;
  return (
    <div className={`flex flex-row items-center min-h-[57px] px-3 border-b last:border-b-0 ${dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.24)]'}`}>
      <span dir="ltr" className="flex-[1.45] text-[#0037B0] font-mono-code text-[11px] leading-[16px] text-left">
        {assessment.id}
      </span>
      <span dir="ltr" className="flex-[0.9] text-[#0037B0] font-mono-code text-[11px] leading-[16px] text-left">
        {patientCode}
      </span>
      <span dir="ltr" className={`flex-[1.1] font-mono-code text-[10px] leading-[15px] text-left ${dark ? 'text-[#CBD5E1]' : 'text-[#657187]'}`}>
        {assessment.date}
      </span>
      <div className="flex-[1.05]">
        <ClinicalStatusBadge status={assessment.status} />
      </div>
      <button
        type="button"
        onClick={openAssessment}
        className="flex-[0.9] text-start cursor-pointer"
      >
        <span className="text-[#0037B0] font-semibold text-[11px] leading-[17px]">{t('فتح التقييم')}</span>
      </button>
    </div>
  );
}

function AssessmentMobileCard({ assessment, onAction }: { assessment: DemoAssessment; onAction: (message: string) => void }) {
  const { t, dark } = useTranslation();
  const navigate = useNavigate();
  const IS_API_MODE = APP_MODE === 'api';
  const openAssessment = () =>
    IS_API_MODE ? navigate(routePaths.assessment(assessment.id)) : onAction(`التقييم ${assessment.id} تجريبي ويحتاج إلى مراجعة الأخصائي.`);
  const { patients } = useDemoClinicalStore();
  const patientCode = (patients.find((p) => p.id === assessment.patientId)?.code) || assessment.patientId;
  return (
    <div
      className={`w-full min-w-0 p-[13px] rounded-[13px] border flex flex-col gap-[10px] ${
        dark ? 'bg-[#202D42]/80 border-[#35445A]' : 'bg-[rgba(238,244,253,0.61)] border-[rgba(196,197,215,0.28)]'
      }`}
    >
      <div className="w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-[6px]">
        <ClinicalStatusBadge status={assessment.status} />
        <span dir="ltr" className="text-[#0037B0] font-mono-code text-[11px] leading-[16px]">
          {assessment.id}
        </span>
      </div>
      <div className="w-full min-w-0 flex flex-row flex-wrap justify-between gap-[10px]">
        <div className="flex-1 min-w-[110px] flex flex-col gap-1 items-end">
          <span className={`text-[10px] ${dark ? 'text-[#C0CAD8]' : 'text-[#6D788A]'}`}>{t('رمز المريض')}</span>
          <span dir="ltr" className="text-[#0037B0] font-mono-code text-[11px] leading-[16px]">
            {patientCode}
          </span>
        </div>
        <div className="flex-1 min-w-[110px] flex flex-col gap-1 items-end">
          <span className={`text-[10px] ${dark ? 'text-[#C0CAD8]' : 'text-[#6D788A]'}`}>{t('تاريخ التقييم')}</span>
          <span dir="ltr" className={`font-mono-code text-[10px] leading-[15px] ${dark ? 'text-[#CBD5E1]' : 'text-[#657187]'}`}>
            {assessment.date}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={openAssessment}
        className={`w-full flex flex-row items-center gap-1 pt-2 border-t cursor-pointer ${
          dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.35)]'
        }`}
      >
        <span className="text-[#0037B0] font-semibold text-[11px] leading-[17px]">{t('فتح التقييم')}</span>
        <Icon name="arrow-left" size={15} color="#0037B0" />
      </button>
    </div>
  );
}

function WorkflowOverview({ compact, counts }: { compact: boolean; counts: WorkflowCount[] }) {
  const { t, dark } = useTranslation();
  const total = counts.reduce((sum, entry) => sum + entry.value, 0);
  const completed = counts.find((entry) => entry.label === 'مكتمل')?.value ?? 0;
  const completedPct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <GlassCard className="w-full" contentClassName={compact ? '!p-[15px] flex flex-col gap-[13px]' : '!p-[21px] flex flex-col gap-[19px]'}>
      <div className="flex flex-row items-center justify-between gap-[10px]">
        <div className="flex-1 flex flex-col items-start gap-[3px]">
          <h2 className={`w-full font-semibold text-[21px] leading-[30px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('سير عمل التقييمات')}
          </h2>
          <p className={`w-full text-[11px] leading-[18px] text-start m-0 ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
            {t('توزيع الحالات الإجرائية')}
          </p>
        </div>
        <div className={`w-[42px] h-[42px] rounded-[13px] flex items-center justify-center shrink-0 ${dark ? 'bg-[#1D2D45]' : 'bg-[#E7F2FF]'}`}>
          <Icon name="chart-donut" size={21} color="#0037B0" />
        </div>
      </div>

      <div className="flex flex-col gap-[9px]">
        <div className={`flex flex-row h-[13px] rounded-full p-[2px] gap-[2px] overflow-hidden ${dark ? 'bg-[#253247]' : 'bg-[#E8EEF7]'}`}>
          {counts.map((entry) => (
            <div key={entry.label} style={{ flex: entry.value, backgroundColor: entry.color }} className="h-full rounded-full" />
          ))}
        </div>
        <div className="w-full min-w-0 flex flex-row flex-wrap justify-between gap-[5px]">
          <span className={`text-[11px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
            {t(`الإجمالي: ${total} تقييم`)}
          </span>
          <span className={`text-[11px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t(`${completedPct}% مكتمل`)}</span>
        </div>
      </div>

      <div className="flex flex-col gap-[9px]">
        {counts.map((entry) => (
          <div
            key={entry.label}
            className={`w-full min-w-0 flex flex-row flex-wrap items-center justify-between px-[13px] py-[11px] rounded-[12px] border ${
              dark ? 'bg-[#202D42]/80 border-[#35445A]' : 'bg-[rgba(238,244,253,0.65)] border-white/92'
            }`}
          >
            <div className="flex-1 min-w-0 flex flex-row items-center gap-[9px]">
              <span className="w-[10px] h-[10px] rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
              <span className={`flex-1 min-w-0 text-[13px] leading-[20px] ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                {t(entry.label)}
              </span>
            </div>
            <span dir="ltr" className={`font-semibold text-[16px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {entry.value}
            </span>
          </div>
        ))}
      </div>

      <p className={`text-[10px] leading-[16px] text-start m-0 ${dark ? 'text-[#AAB8CB]' : 'text-[#778297]'}`}>
        {t('بيانات إجرائية تجريبية، لا تُعد نتيجة سريرية.')}
      </p>
    </GlassCard>
  );
}

function PrivacyReminder({ compact }: { compact: boolean }) {
  const { t, dark } = useTranslation();
  return (
    <GlassCard tone="blue" className="w-full" contentClassName={compact ? '!p-[15px] flex flex-col gap-[10px]' : '!p-5 flex flex-col gap-[10px]'}>
      <div className="flex flex-row items-center gap-[9px]">
        <Icon name="shield-lock-outline" size={21} color="#0037B0" />
        <span className={`font-semibold text-[15px] leading-[22px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t(ar.privacyTitle)}
        </span>
      </div>
      <p className={`text-[12px] leading-[21px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#556175]'}`}>
        {t(ar.privacyBody)}
      </p>
      <div className={`flex flex-row items-center gap-[7px] pt-2 border-t ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.4)]'}`}>
        <Icon name="account-check-outline" size={16} color="#0037B0" />
        <span className="text-[#0037B0] font-medium text-[11px]">{t('التفسير النهائي للأخصائي فقط')}</span>
      </div>
    </GlassCard>
  );
}

function EmptyState() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-row items-center justify-center gap-[7px] py-5">
      <Icon name="magnify" size={19} color="#738098" />
      <span className="text-[#6A768A] text-[12px]">{t('لا توجد نتائج مطابقة')}</span>
    </div>
  );
}

function NoticeBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const { t, dark } = useTranslation();
  return (
    <div
      className={`w-full min-w-0 flex flex-row items-start gap-[10px] px-[14px] py-[11px] rounded-[12px] border ${
        dark ? 'bg-[#1D2D45]/95 border-[#35445A]' : 'bg-[rgba(234,241,255,0.95)] border-[#CFDCFA]'
      }`}
    >
      <Icon name="information-outline" size={18} color="#0037B0" />
      <span className={`flex-1 min-w-0 text-start font-medium text-[12px] leading-[20px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t(message)}
      </span>
      <button type="button" onClick={onDismiss} aria-label={t('إغلاق الإشعار')} className="cursor-pointer">
        <Icon name="close" size={18} color="#0037B0" />
      </button>
    </div>
  );
}

function BottomNavigation({ selected, onSelect }: { selected: string; onSelect: (label: string) => void }) {
  const { t, dark } = useTranslation();
  const mobileItems: NavItem[] = [...NAV_ITEMS.slice(0, 3), { label: 'التقارير', icon: 'file-chart-outline' }];
  return (
    <nav
      className={`fixed bottom-0 left-0 right-0 min-h-[70px] pt-2 pb-[max(8px,env(safe-area-inset-bottom))] px-[7px] flex flex-row justify-around items-center border-t backdrop-blur-md z-30 ${
        dark
          ? 'bg-[#172235]/95 border-[#35445A] shadow-[0_-4px_18px_rgba(0,0,0,0.3)]'
          : 'bg-white/92 border-white/98 shadow-[0_-4px_18px_rgba(15,23,42,0.08)]'
      }`}
    >
      {mobileItems.map((item) => {
        const active = selected === item.label;
        return (
          <button
            type="button"
            key={item.label}
            onClick={() => onSelect(item.label)}
            className="flex-1 flex flex-col items-center justify-center gap-[2px] cursor-pointer"
          >
            <span
              className={`min-w-[45px] h-[30px] rounded-[16px] flex items-center justify-center ${
                active ? 'bg-[#0037B0]' : ''
              }`}
            >
              <Icon name={item.icon} size={20} color={active ? '#FFFFFF' : '#69768B'} />
            </span>
            <span
              className={`font-medium text-[9px] leading-[13px] text-center truncate max-w-full ${
                active ? 'text-[#0037B0]' : dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'
              }`}
            >
              {t(item.label === ar.assessments ? 'التقييم' : item.label)}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

function DrawerOverlay({
  selected,
  onClose,
  onSelect,
  onAction,
  locale,
}: {
  selected: string;
  onClose: () => void;
  onSelect: (label: string) => void;
  onAction: (message: string) => void;
  locale: 'ar' | 'fr' | 'en';
}) {
  const { t, dark } = useTranslation();
  return (
    <div className="fixed inset-0 z-40 flex flex-row">
      <div className="fixed inset-0 bg-[#0F172A]/28" onClick={onClose} />
      <aside
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className={`fixed top-0 right-0 bottom-0 w-[300px] max-w-[84vw] h-full px-[22px] pt-[18px] pb-5 border-l flex flex-col z-50 shadow-[-8px_0_28px_rgba(15,23,42,0.18)] ${
          dark ? 'bg-[#172235] border-[#35445A]' : 'bg-[rgba(250,252,255,0.98)] border-white/90'
        }`}
      >
        <div className={`flex flex-row items-center justify-between pb-[22px] border-b ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.35)]'}`}>
          <BrandMark />
          <button
            type="button"
            aria-label={t('إغلاق القائمة')}
            onClick={onClose}
            className={`w-[38px] h-[38px] rounded-[12px] flex items-center justify-center cursor-pointer ${
              dark ? 'bg-[#1D2D45]' : 'bg-[#EEF4FD]'
            }`}
          >
            <Icon name="close" size={21} color={dark ? '#F1F5F9' : '#0F172A'} />
          </button>
        </div>
        <div className="pt-[22px] flex flex-col gap-[5px]">
          {NAV_ITEMS.map((item) => (
            <NavigationRow key={item.label} item={item} active={selected === item.label} onPress={() => onSelect(item.label)} mobile />
          ))}
        </div>
        <div className="mt-auto">
          <SidebarFooter onAction={onAction} />
        </div>
      </aside>
    </div>
  );
}
