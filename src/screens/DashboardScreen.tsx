import { ThemedPressable as Pressable, ThemedText as Text, ThemedTextInput as TextInput, ThemedView as View } from '../components/LocaleTheme';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedLinearGradient as LinearGradient } from '../components/LocaleTheme';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from '../components/LocaleTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedSafeAreaView as SafeAreaView } from '../components/LocaleTheme';
import { useRouter, type Href } from 'expo-router';
import { DEFAULT_PATIENT_ID, routePaths } from '../navigation/routes';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { BrandMark } from '../components/BrandMark';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { GlassCard } from '../components/GlassCard';
import { MetricCard } from '../components/MetricCard';
import { ar } from '../localization/ar';
import { demoAssessments, demoPatients, dashboardStats, workflowCounts } from '../services/demoDashboardData';
import type { DemoAssessment, DemoPatient } from '../types/dashboard';
import { colors, font, radius, spacing } from '../theme/tokens';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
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
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { createAssessment, preferences } = useDemoClinicalStore();
  const insets = useSafeAreaInsets();
  const desktop = width >= 1200;
  const wide = width >= 1360;
  const compact = width < 520;
  const statsSingleColumn = width < 340;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedNav, setSelectedNav] = useState<string>(ar.dashboard);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');

  const filteredPatients = useMemo(() => demoPatients.filter((patient) => {
    const target = `${patient.id} ${patient.displayName}`.toLowerCase();
    return target.includes(query.trim().toLowerCase());
  }), [query]);
  const filteredAssessments = useMemo(() => demoAssessments.filter((assessment) => {
    return `${assessment.id} ${assessment.patientId}`.toLowerCase().includes(query.trim().toLowerCase());
  }), [query]);

  const announce = (message: string) => {
    setNotice(message);
    setDrawerOpen(false);
    setNotificationsOpen(false);
    setProfileOpen(false);
    setTimeout(() => setNotice(''), 3200);
  };

  const navigate = (href: string) => { setDrawerOpen(false); router.push(href as Href); };
  const handleDashboardAction = (message: string) => message.startsWith('/') ? navigate(message) : announce(message);
  const onSelectNav = (label: string) => {
    setSelectedNav(label); setDrawerOpen(false);
    const routes: Record<string, string> = { [ar.dashboard]: routePaths.dashboard, [ar.patients]: routePaths.patients, [ar.assessments]: routePaths.assessment(), [ar.voiceAnalysis]: routePaths.results(), [ar.reports]: routePaths.report(), [ar.therapy]: routePaths.therapy, [ar.settings]: routePaths.settings };
    navigate(routes[label] ?? routePaths.dashboard);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={[styles.root, { direction: preferences.locale === 'ar' ? 'rtl' : 'ltr' }]}>
        {preferences.appearance !== 'dark' && <Atmosphere />}
        <View style={[styles.appShell, desktop && styles.desktopShell]}>
          {desktop && (
            <Sidebar selected={selectedNav} onSelect={onSelectNav} onAction={handleDashboardAction} />
          )}

          <View style={styles.workspace}>
            {!desktop && (
              <MobileTopBar
                compact={compact}
                onMenu={() => setDrawerOpen(true)}
                onSearch={() => setSearchOpen((open) => !open)}
                onNotifications={() => { setNotificationsOpen((open) => !open); setProfileOpen(false); }}
                onProfile={() => { setProfileOpen((open) => !open); setNotificationsOpen(false); }}
                onAction={handleDashboardAction}
                notificationsOpen={notificationsOpen}
                profileOpen={profileOpen}
              />
            )}

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[
                styles.content,
                desktop ? styles.desktopContent : styles.mobileContent,
                !desktop && { paddingBottom: 24 },
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <DashboardHeader
                desktop={desktop}
                compact={compact}
                searchOpen={searchOpen}
                query={query}
                onQuery={setQuery}
                onNotifications={() => { setNotificationsOpen((open) => !open); setProfileOpen(false); }}
                onProfile={() => { setProfileOpen((open) => !open); setNotificationsOpen(false); }}
                onAction={handleDashboardAction}
                notificationsOpen={notificationsOpen}
                profileOpen={profileOpen}
              />

              {notice ? <NoticeBanner message={notice} onDismiss={() => setNotice('')} /> : null}

              <View style={[styles.statsGrid, statsSingleColumn && styles.statsGridSingleColumn]}>
                {dashboardStats.map((stat) => (
                  <MetricCard key={stat.label} stat={stat} compact={compact} singleColumn={statsSingleColumn} />
                ))}
              </View>

              <QuickActions desktop={wide} compact={compact} onAction={(target) => target === 'NEW_ASSESSMENT' ? navigate(routePaths.assessment(createAssessment(DEFAULT_PATIENT_ID).id)) : navigate(target)} />

              <View style={[styles.lowerGrid, wide && styles.lowerGridDesktop]}>
                <View style={[styles.recordsColumn, wide && styles.recordsColumnDesktop]}>
                  <RecentPatients patients={filteredPatients} desktop={wide} compact={compact} onAction={(href) => href.startsWith('/') ? navigate(href) : navigate(routePaths.patient(href))} />
                  <RecentAssessments assessments={filteredAssessments} desktop={wide} compact={compact} onAction={(href) => navigate(href)} />
                </View>
                <View style={[styles.workflowColumn, wide && styles.workflowColumnDesktop]}>
                  <WorkflowOverview compact={compact} />
                  <PrivacyReminder compact={compact} />
                </View>
              </View>
              <Text style={styles.footerNote}>بيانات العرض فقط · لا تمثل سجلات مرضى حقيقية</Text>
            </ScrollView>
          </View>
        </View>

        {!desktop && (
          <BottomNavigation selected={selectedNav} bottomInset={insets.bottom} onSelect={onSelectNav} />
        )}
        {drawerOpen && (
          <DrawerOverlay
            selected={selectedNav}
            onClose={() => setDrawerOpen(false)}
            onSelect={onSelectNav}
            onAction={handleDashboardAction}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function Atmosphere() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.atmosphere]}>
      <LinearGradient colors={['#E7F2FF', '#F7F9FF', '#EEF4FD']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.ribbonTop} />
      <View style={styles.ribbonBottom} />
      <View style={styles.glowOne} />
      <View style={styles.glowTwo} />
    </View>
  );
}

function Sidebar({ selected, onSelect, onAction }: { selected: string; onSelect: (label: string) => void; onAction: (message: string) => void }) {
  return (
    <View style={styles.sidebar}>
      <View>
        <View style={styles.sidebarBrand}>
          <BrandMark />
          <View style={styles.languagePill}><Text style={styles.languageText}>AR</Text></View>
        </View>
        <View style={styles.sidebarLinks}>
          {NAV_ITEMS.map((item) => <NavigationRow key={item.label} item={item} active={selected === item.label} onPress={() => onSelect(item.label)} />)}
        </View>
      </View>
      <SidebarFooter onAction={onAction} />
    </View>
  );
}

function SidebarFooter({ onAction }: { onAction: (message: string) => void }) {
  const { preferences } = useDemoClinicalStore();
  const activeLanguage = preferences.locale.toUpperCase();
  return (
    <View style={styles.sidebarFooter}>
      <View style={styles.protectedBox}>
        <View style={styles.protectedTitle}>
          <MaterialCommunityIcons name="shield-check-outline" size={18} color={colors.primary} />
          <Text style={styles.protectedHeading}>بيئة عرض تجريبية</Text>
        </View>
        <Text style={styles.protectedCopy}>بيانات عرض مجهولة فقط؛ لا توجد قاعدة بيانات أو تخزين آمن في هذا النموذج.</Text>
      </View>
      <View style={styles.languageRow}>
        <Text style={styles.languageCaption}>اللغة المفعلة</Text>
        <View style={styles.localeChoices}>
          {['AR', 'FR', 'EN'].map((lang) => (
            <Pressable key={lang} onPress={() => lang !== activeLanguage && onAction(routePaths.settings)} style={[styles.localeButton, lang === activeLanguage && styles.localeActive]}>
              <Text style={[styles.localeText, lang === activeLanguage && styles.localeTextActive]}>{lang}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

function NavigationRow({ item, active, onPress, mobile = false }: { item: NavItem; active: boolean; onPress: () => void; mobile?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.label} onPress={onPress} style={({ pressed }) => [styles.navRow, active && styles.navRowActive, mobile && styles.navRowMobile, pressed && styles.pressed]}>
      {active ? (
        <LinearGradient colors={[colors.primary, colors.electricBlue]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
      ) : null}
      <MaterialCommunityIcons name={item.icon} size={21} color={active ? colors.white : '#566276'} />
      <Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>
      {active && <View style={styles.activeBar} />}
    </Pressable>
  );
}

function DashboardHeader({
  desktop, compact, searchOpen, query, onQuery, onNotifications, onProfile, onAction, notificationsOpen, profileOpen,
}: {
  desktop: boolean; compact: boolean; searchOpen: boolean; query: string; onQuery: (value: string) => void;
  onNotifications: () => void; onProfile: () => void; onAction: (message: string) => void;
  notificationsOpen: boolean; profileOpen: boolean;
}) {
  return (
    <View style={[styles.header, !desktop && styles.mobileDashboardHeader]}>
      <View style={styles.greetingBlock}>
        <View style={styles.greetingTitleRow}>
          <Text style={[styles.greeting, compact && styles.greetingCompact]}>{ar.welcome}</Text>
          <View style={styles.datePill}><Text style={styles.dateText}>{ar.today}</Text></View>
          <View style={styles.demoPill}><Text style={styles.demoPillText}>بيانات تجريبية</Text></View>
        </View>
        <Text style={styles.subtitle}>{ar.overview}</Text>
      </View>
      {desktop && (
        <View style={styles.headerTools}>
          <SearchBox value={query} onChange={onQuery} compact={false} />
          <View style={styles.popoverAnchor}>
            <IconButton label="الإشعارات" icon="bell-outline" onPress={onNotifications} badge="3" />
            {notificationsOpen && <NotificationPopover />}
          </View>
          <View style={styles.popoverAnchor}>
            <Pressable onPress={onProfile} style={styles.profileButton}>
              <Avatar />
              <View style={styles.profileText}>
                <Text style={styles.profileName}>مستخدم العرض</Text>
                <Text style={styles.profileRole}>أخصائية تقويم النطق</Text>
              </View>
              <MaterialCommunityIcons name="chevron-down" size={18} color="#657084" />
            </Pressable>
            {profileOpen && <ProfilePopover onAction={onAction} />}
          </View>
        </View>
      )}
      {!desktop && searchOpen && <SearchBox value={query} onChange={onQuery} compact={compact} />}
    </View>
  );
}

function MobileTopBar({ compact, onMenu, onSearch, onNotifications, onProfile, onAction, notificationsOpen, profileOpen }: {
  compact: boolean; onMenu: () => void; onSearch: () => void; onNotifications: () => void; onProfile: () => void; onAction: (message: string) => void; notificationsOpen: boolean; profileOpen: boolean;
}) {
  return (
    <View style={[styles.mobileTopBar, compact && styles.mobileTopBarCompact]}>
      <View style={styles.mobileBrand}><BrandMark compact /><Text style={styles.mobileBrandName}>نَبْرَة</Text></View>
      <View style={styles.mobileTopActions}>
        <IconButton label="بحث" icon="magnify" onPress={onSearch} />
        <View style={styles.popoverAnchor}>
          <IconButton label="الإشعارات" icon="bell-outline" onPress={onNotifications} badge="3" />
          {notificationsOpen && <NotificationPopover mobile />}
        </View>
        <View style={styles.popoverAnchor}>
          <Pressable accessibilityRole="button" accessibilityLabel="الملف المهني" onPress={onProfile} style={styles.avatarTouch}><Avatar small /></Pressable>
          {profileOpen && <ProfilePopover mobile onAction={onAction} />}
        </View>
        <IconButton label="فتح القائمة" icon="menu" onPress={onMenu} />
      </View>
    </View>
  );
}

function SearchBox({ value, onChange, compact }: { value: string; onChange: (value: string) => void; compact: boolean }) {
  return (
    <View style={[styles.searchBox, compact && styles.searchBoxMobile]}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="ابحث برمز المريض..."
        placeholderTextColor="#778297"
        accessibilityLabel="البحث عن مريض أو تقييم"
        style={styles.searchInput}
        textAlign="right"
        autoCapitalize="none"
      />
      <MaterialCommunityIcons name="magnify" size={21} color="#566276" />
      {value.length > 0 && <Pressable onPress={() => onChange('')}><MaterialCommunityIcons name="close-circle" size={17} color="#8490A3" /></Pressable>}
    </View>
  );
}

function IconButton({ label, icon, onPress, badge }: { label: string; icon: IconName; onPress: () => void; badge?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
      <MaterialCommunityIcons name={icon} size={21} color={colors.navy} />
      {badge && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{badge}</Text></View>}
    </Pressable>
  );
}

function Avatar({ small = false }: { small?: boolean }) {
  return (
    <View style={[styles.avatar, small && styles.avatarSmall]}>
      <MaterialCommunityIcons name="account" size={small ? 20 : 22} color={colors.primary} />
    </View>
  );
}

function NotificationPopover({ mobile = false }: { mobile?: boolean }) {
  const { width } = useWindowDimensions();
  return (
    <View style={[styles.popover, mobile && styles.popoverMobile, mobile && { width: Math.min(275, Math.max(220, width - 56)) }]}>
      <View style={styles.popoverHeader}>
        <Text style={styles.popoverTitle}>تنبيهات عرض تجريبية</Text>
        <Text style={styles.newCount}>3 تجريبية</Text>
      </View>
      <View style={styles.notificationRow}>
        <View style={styles.notificationIcon}><MaterialCommunityIcons name="content-save-outline" size={17} color={colors.primary} /></View>
        <View style={styles.notificationCopy}><Text style={styles.notificationText}>تم حفظ مسودة التقييم</Text><Text style={styles.codeText}>ASM-2026-104</Text></View>
      </View>
      <View style={styles.notificationRow}>
        <View style={styles.notificationIcon}><MaterialCommunityIcons name="account-clock-outline" size={17} color={colors.warning} /></View>
        <View style={styles.notificationCopy}><Text style={styles.notificationText}>تذكير بمراجعة ملف</Text><Text style={styles.codeText}>PAT-002</Text></View>
      </View>
    </View>
  );
}

function ProfilePopover({ onAction, mobile = false }: { onAction?: (message: string) => void; mobile?: boolean }) {
  return (
    <View style={[styles.profilePopover, mobile && styles.profilePopoverMobile]}>
      <Pressable style={styles.profileMenuRow} onPress={() => onAction?.('الملف المهني غير متاح في هذه النسخة الأولية.')}><MaterialCommunityIcons name="account-outline" size={18} color={colors.primary} /><Text style={styles.profileMenuText}>الملف المهني — غير مفعّل</Text></Pressable>
      <Pressable style={styles.profileMenuRow} onPress={() => onAction?.(routePaths.settings)}><MaterialCommunityIcons name="cog-outline" size={18} color={colors.primary} /><Text style={styles.profileMenuText}>معلومات الإعدادات</Text></Pressable>
    </View>
  );
}

function QuickActions({ desktop, compact, onAction }: { desktop: boolean; compact: boolean; onAction: (message: string) => void }) {
  const actions = [
    { title: 'بدء تقييم سريري', description: 'فتح مساحة تقييم تجريبية وتسجيل الملاحظات السريرية', icon: 'microphone-outline' as IconName, primary: true, message: 'NEW_ASSESSMENT' },
    { title: 'إضافة مريض جديد', description: 'إنشاء ملف عرض محلي جديد', icon: 'account-plus-outline' as IconName, primary: false, message: routePaths.addPatient },
    { title: 'عرض التقارير', description: 'مراجعة معاينة تقرير سريري تجريبية', icon: 'file-chart-outline' as IconName, primary: false, message: routePaths.report() },
  ];
  return (
    <View style={styles.section}>
      <SectionHeading title="الإجراءات السريعة" />
      <View style={[styles.actionsGrid, desktop && styles.actionsGridDesktop]}>
        {actions.map((action) => (
          <Pressable key={action.title} onPress={() => onAction(action.message)} style={({ pressed }) => [styles.actionShell, desktop && styles.actionShellDesktop, pressed && styles.pressed]}>
            {action.primary ? (
              <LinearGradient colors={[colors.primary, colors.electricBlue]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[styles.actionCard, styles.actionPrimary, compact && styles.actionCardCompact]}>
                <View style={styles.actionTop}>
                  <View style={[styles.actionIcon, styles.actionIconPrimary]}><MaterialCommunityIcons name={action.icon} size={22} color={colors.white} /></View>
                  <MaterialCommunityIcons name="arrow-left" size={19} color="rgba(255,255,255,0.85)" />
                </View>
                <Text style={[styles.actionTitle, styles.actionTitlePrimary]}>{action.title}</Text>
                <Text style={[styles.actionDescription, styles.actionDescriptionPrimary]}>{action.description}</Text>
              </LinearGradient>
            ) : (
              <GlassCard style={styles.actionCard} contentStyle={[styles.actionContent, compact && styles.actionCardCompact]}>
                <View style={styles.actionTop}>
                  <View style={styles.actionIcon}><MaterialCommunityIcons name={action.icon} size={22} color={colors.primary} /></View>
                  <MaterialCommunityIcons name="arrow-left" size={19} color={colors.primary} />
                </View>
                <Text style={styles.actionTitle}>{action.title}</Text>
                <Text style={styles.actionDescription}>{action.description}</Text>
              </GlassCard>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function SectionHeading({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeadingRow}>
      <View style={styles.sectionHeadingCopy}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {action && <Pressable onPress={onAction} style={styles.textAction}><Text style={styles.textActionLabel}>{action}</Text><MaterialCommunityIcons name="arrow-left" size={16} color={colors.primary} /></Pressable>}
    </View>
  );
}

function RecentPatients({ patients, desktop, compact, onAction }: { patients: DemoPatient[]; desktop: boolean; compact: boolean; onAction: (message: string) => void }) {
  return (
    <GlassCard style={styles.panel} contentStyle={[styles.panelContent, compact && styles.panelContentCompact]}>
      <SectionHeading title="المرضى مؤخراً" subtitle="سجلات عرض مجهولة" action="عرض الكل" onAction={() => onAction(routePaths.patients)} />
      {desktop ? (
        <View style={styles.tableWrap}>
          <View style={styles.patientTableHeader}>
            <Text style={[styles.tableHeader, styles.patientCodeCol]}>رمز المريض</Text>
            <Text style={[styles.tableHeader, styles.patientNameCol]}>اسم المريض</Text>
            <Text style={[styles.tableHeader, styles.patientDateCol]}>تاريخ آخر تقييم</Text>
            <Text style={[styles.tableHeader, styles.patientStatusCol]}>حالة الملف</Text>
            <Text style={[styles.tableHeader, styles.patientActionCol]}>الإجراء</Text>
          </View>
          {patients.map((patient) => <PatientTableRow key={patient.id} patient={patient} onAction={onAction} />)}
          {patients.length === 0 && <EmptyState />}
        </View>
      ) : (
        <View style={styles.mobileRecordsList}>
          {patients.map((patient) => <PatientMobileCard key={patient.id} patient={patient} onAction={onAction} />)}
          {patients.length === 0 && <EmptyState />}
        </View>
      )}
    </GlassCard>
  );
}

function PatientTableRow({ patient, onAction }: { patient: DemoPatient; onAction: (message: string) => void }) {
  return (
    <View style={styles.patientTableRow}>
      <Text style={[styles.codeValue, styles.patientCodeCol]}>{patient.id}</Text>
      <Text translateText={false} numberOfLines={1} style={[styles.patientName, styles.patientNameCol]}>{patient.displayName}</Text>
      <Text style={[styles.codeMuted, styles.patientDateCol]}>{patient.lastActivity}</Text>
      <View style={styles.patientStatusCol}><ClinicalStatusBadge status={patient.status} /></View>
      <Pressable onPress={() => onAction(`ملف ${patient.id} تجريبي ولا يحتوي بيانات سريرية حقيقية.`)} style={styles.patientActionCol}><Text style={styles.rowAction}>عرض الملف</Text></Pressable>
    </View>
  );
}

function PatientMobileCard({ patient, onAction }: { patient: DemoPatient; onAction: (message: string) => void }) {
  return (
    <View style={styles.mobileRecord}>
      <View style={styles.mobileRecordTop}>
        <ClinicalStatusBadge status={patient.status} />
        <Text style={styles.codeValue}>{patient.id}</Text>
      </View>
      <Text translateText={false} style={styles.mobilePatientName}>{patient.displayName}</Text>
      <View style={styles.mobileRecordBottom}>
        <View style={styles.mobileDateLine}><MaterialCommunityIcons name="calendar-blank-outline" size={15} color="#69768B" /><Text style={styles.codeMuted}>{patient.lastActivity}</Text></View>
        <Pressable onPress={() => onAction(`ملف ${patient.id} تجريبي ولا يحتوي بيانات سريرية حقيقية.`)}><Text style={styles.rowAction}>عرض الملف</Text></Pressable>
      </View>
    </View>
  );
}

function RecentAssessments({ assessments, desktop, compact, onAction }: { assessments: DemoAssessment[]; desktop: boolean; compact: boolean; onAction: (message: string) => void }) {
  return (
    <GlassCard style={styles.panel} contentStyle={[styles.panelContent, compact && styles.panelContentCompact]}>
      <SectionHeading title="التقييمات الأخيرة" subtitle="حالة جلسات التقييم السريري دون تشخيص آلي" action="سجل التقييمات" onAction={() => onAction(routePaths.assessment())} />
      {desktop ? (
        <View style={styles.tableWrap}>
          <View style={styles.assessmentTableHeader}>
            <Text style={[styles.tableHeader, styles.assessmentIdCol]}>معرف التقييم</Text>
            <Text style={[styles.tableHeader, styles.assessmentPatientCol]}>رمز المريض</Text>
            <Text style={[styles.tableHeader, styles.assessmentDateCol]}>تاريخ التقييم</Text>
            <Text style={[styles.tableHeader, styles.assessmentStatusCol]}>الحالة</Text>
            <Text style={[styles.tableHeader, styles.assessmentActionCol]}>الإجراء</Text>
          </View>
          {assessments.map((assessment) => <AssessmentTableRow key={assessment.id} assessment={assessment} onAction={onAction} />)}
          {assessments.length === 0 && <EmptyState />}
        </View>
      ) : (
        <View style={styles.mobileRecordsList}>
          {assessments.map((assessment) => <AssessmentMobileCard key={assessment.id} assessment={assessment} onAction={onAction} />)}
          {assessments.length === 0 && <EmptyState />}
        </View>
      )}
    </GlassCard>
  );
}

function AssessmentTableRow({ assessment, onAction }: { assessment: DemoAssessment; onAction: (message: string) => void }) {
  return (
    <View style={styles.assessmentTableRow}>
      <Text style={[styles.codeValue, styles.assessmentIdCol]}>{assessment.id}</Text>
      <Text style={[styles.codeBlue, styles.assessmentPatientCol]}>{assessment.patientId}</Text>
      <Text style={[styles.codeMuted, styles.assessmentDateCol]}>{assessment.date}</Text>
      <View style={styles.assessmentStatusCol}><ClinicalStatusBadge status={assessment.status} /></View>
      <Pressable onPress={() => onAction(`التقييم ${assessment.id} تجريبي ويحتاج إلى مراجعة الأخصائي.`)} style={styles.assessmentActionCol}><Text style={styles.rowAction}>فتح التقييم</Text></Pressable>
    </View>
  );
}

function AssessmentMobileCard({ assessment, onAction }: { assessment: DemoAssessment; onAction: (message: string) => void }) {
  return (
    <View style={styles.mobileRecord}>
      <View style={styles.mobileRecordTop}>
        <ClinicalStatusBadge status={assessment.status} />
        <Text style={styles.codeValue}>{assessment.id}</Text>
      </View>
      <View style={styles.assessmentMeta}>
        <View style={styles.assessmentMetaCell}><Text style={styles.metaLabel}>رمز المريض</Text><Text style={styles.codeBlue}>{assessment.patientId}</Text></View>
        <View style={styles.assessmentMetaCell}><Text style={styles.metaLabel}>تاريخ التقييم</Text><Text style={styles.codeMuted}>{assessment.date}</Text></View>
      </View>
      <Pressable onPress={() => onAction(`التقييم ${assessment.id} تجريبي ويحتاج إلى مراجعة الأخصائي.`)} style={styles.mobileOpenAction}><Text style={styles.rowAction}>فتح التقييم</Text><MaterialCommunityIcons name="arrow-left" size={15} color={colors.primary} /></Pressable>
    </View>
  );
}

function WorkflowOverview({ compact }: { compact: boolean }) {
  const total = workflowCounts.reduce((sum, entry) => sum + entry.value, 0);
  return (
    <GlassCard style={styles.workflowCard} contentStyle={[styles.workflowContent, compact && styles.panelContentCompact]}>
      <View style={styles.workflowTitleRow}>
        <View style={styles.workflowHeadingCopy}>
          <Text style={styles.sectionTitle}>سير عمل التقييمات</Text>
          <Text style={styles.sectionSubtitle}>توزيع الحالات الإجرائية (تجريبي)</Text>
        </View>
        <View style={styles.workflowIcon}><MaterialCommunityIcons name="chart-donut" size={21} color={colors.primary} /></View>
      </View>
      <View style={styles.progressArea}>
        <View style={styles.progressTrack}>
          {workflowCounts.map((entry) => <View key={entry.label} style={{ flex: entry.value, backgroundColor: entry.color }} />)}
        </View>
        <View style={styles.progressLabels}><Text style={styles.sectionSubtitle}>الإجمالي: {total} تقييم</Text><Text style={styles.sectionSubtitle}>86% مكتمل</Text></View>
      </View>
      <View style={styles.workflowBreakdown}>
        {workflowCounts.map((entry) => (
          <View key={entry.label} style={styles.workflowLine}>
            <View style={styles.workflowLineLabel}><View style={[styles.workflowDot, { backgroundColor: entry.color }]} /><Text style={styles.workflowLineText}>{entry.label}</Text></View>
            <Text style={styles.workflowCount}>{entry.value}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.demoFootnote}>بيانات إجرائية تجريبية، لا تُعد نتيجة سريرية.</Text>
    </GlassCard>
  );
}

function PrivacyReminder({ compact }: { compact: boolean }) {
  return (
    <GlassCard tone="blue" style={styles.privacyCard} contentStyle={[styles.privacyContent, compact && styles.panelContentCompact]}>
      <View style={styles.privacyHeading}><MaterialCommunityIcons name="shield-lock-outline" size={21} color={colors.primary} /><Text style={styles.privacyTitle}>{ar.privacyTitle}</Text></View>
      <Text style={styles.privacyBody}>{ar.privacyBody}</Text>
      <View style={styles.privacyRule}><MaterialCommunityIcons name="account-check-outline" size={16} color={colors.primary} /><Text style={styles.privacyRuleText}>التفسير النهائي للأخصائي فقط</Text></View>
    </GlassCard>
  );
}

function EmptyState() {
  return <View style={styles.emptyState}><MaterialCommunityIcons name="magnify" size={19} color="#738098" /><Text style={styles.emptyText}>لا توجد نتائج مطابقة</Text></View>;
}

function NoticeBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <View style={styles.noticeBanner}>
      <MaterialCommunityIcons name="information-outline" size={18} color={colors.primary} />
      <Text style={styles.noticeText}>{message}</Text>
      <Pressable onPress={onDismiss} accessibilityLabel="إغلاق الإشعار"><MaterialCommunityIcons name="close" size={18} color={colors.primary} /></Pressable>
    </View>
  );
}

function BottomNavigation({ selected, bottomInset, onSelect }: { selected: string; bottomInset: number; onSelect: (label: string) => void }) {
  const mobileItems = NAV_ITEMS.slice(0, 3).concat([{ label: 'التقارير', icon: 'file-chart-outline' as IconName }]);
  return (
    <View style={[styles.bottomBar, { paddingBottom: Math.max(bottomInset, 8) }]}>
      {mobileItems.map((item) => {
        const active = selected === item.label;
        return (
          <Pressable key={item.label} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: active }} onPress={() => onSelect(item.label)} style={styles.bottomItem}>
            <View style={[styles.bottomIconPill, active && styles.bottomIconPillActive]}><MaterialCommunityIcons name={item.icon} size={20} color={active ? colors.white : '#69768B'} /></View>
            <Text numberOfLines={1} style={[styles.bottomLabel, active && styles.bottomLabelActive]}>{item.label === ar.assessments ? 'التقييم' : item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function DrawerOverlay({ selected, onClose, onSelect, onAction }: { selected: string; onClose: () => void; onSelect: (label: string) => void; onAction: (message: string) => void }) {
  return (
    <View style={styles.drawerRoot}>
      <Pressable style={styles.drawerScrim} onPress={onClose} />
      <View style={styles.drawerPanel}>
        <View style={styles.drawerHeader}><BrandMark /><Pressable accessibilityRole="button" accessibilityLabel="إغلاق القائمة" onPress={onClose} style={styles.drawerClose}><MaterialCommunityIcons name="close" size={21} color={colors.navy} /></Pressable></View>
        <View style={styles.drawerLinks}>{NAV_ITEMS.map((item) => <NavigationRow key={item.label} item={item} active={selected === item.label} onPress={() => onSelect(item.label)} mobile />)}</View>
        <View style={styles.drawerFooter}><SidebarFooter onAction={onAction} /></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  root: { flex: 1, backgroundColor: colors.background, direction: 'rtl' },
  appShell: { flex: 1, width: '100%', minWidth: 0 },
  desktopShell: { flexDirection: 'row' },
  workspace: { flex: 1, width: '100%', minWidth: 0 },
  scroll: { flex: 1 },
  content: { width: '100%', minWidth: 0, gap: spacing.section },
  desktopContent: { paddingHorizontal: 32, paddingTop: 28, paddingBottom: 36, maxWidth: 1680, width: '100%', minWidth: 0, alignSelf: 'center' },
  mobileContent: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 24, gap: 22, minWidth: 0 },
  atmosphere: { overflow: 'hidden' },
  ribbonTop: { position: 'absolute', width: '120%', height: 165, top: -100, left: -40, backgroundColor: 'rgba(56,189,248,0.10)', borderRadius: 140, transform: [{ rotate: '-7deg' }] },
  ribbonBottom: { position: 'absolute', width: '120%', height: 155, bottom: 60, right: -90, backgroundColor: 'rgba(37,99,235,0.055)', borderRadius: 160, transform: [{ rotate: '-9deg' }] },
  glowOne: { position: 'absolute', width: 270, height: 270, top: 50, right: -125, borderRadius: 140, backgroundColor: 'rgba(56,189,248,0.055)' },
  glowTwo: { position: 'absolute', width: 250, height: 250, top: '42%', left: -150, borderRadius: 150, backgroundColor: 'rgba(37,99,235,0.035)' },
  sidebar: { width: 272, paddingHorizontal: 24, paddingTop: 27, paddingBottom: 24, backgroundColor: 'rgba(255,255,255,0.73)', borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.9)', borderRightWidth: 1, borderRightColor: 'rgba(196,197,215,0.25)', justifyContent: 'space-between', shadowColor: colors.navy, shadowOpacity: 0.05, shadowRadius: 18, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  sidebarBrand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, marginBottom: 34 },
  languagePill: { backgroundColor: colors.iceBlue, borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 4 },
  languageText: { color: colors.primary, fontFamily: font.medium, fontSize: 11, lineHeight: 15 },
  sidebarLinks: { gap: 5 },
  navRow: { minHeight: 48, paddingHorizontal: 14, borderRadius: 11, overflow: 'hidden', position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 14 },
  navRowActive: { shadowColor: colors.electricBlue, shadowOpacity: 0.2, shadowRadius: 9, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  navRowMobile: { minHeight: 49 },
  navText: { flex: 1, textAlign: 'right', color: '#566276', fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  navTextActive: { color: colors.white },
  activeBar: { width: 3, height: 22, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.88)' },
  sidebarFooter: { paddingTop: 20, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.4)', gap: 18 },
  protectedBox: { padding: 14, borderRadius: 14, backgroundColor: 'rgba(238,244,253,0.8)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)', gap: 8 },
  protectedTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  protectedHeading: { color: colors.navy, fontFamily: font.semibold, fontSize: 12, lineHeight: 17 },
  protectedCopy: { color: '#596579', fontFamily: font.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' },
  languageRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 5 },
  languageCaption: { color: '#677388', fontFamily: font.medium, fontSize: 11 },
  localeChoices: { flexDirection: 'row', gap: 4 },
  localeButton: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5 },
  localeActive: { backgroundColor: colors.primary },
  localeText: { color: '#6C778A', fontFamily: font.mono, fontSize: 10 },
  localeTextActive: { color: colors.white },
  header: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 20, minHeight: 72 },
  mobileDashboardHeader: { alignItems: 'flex-start', flexDirection: 'column', gap: 12, minHeight: 0 },
  greetingBlock: { gap: 5, flex: 1 },
  greetingTitleRow: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  greeting: { color: colors.ink, fontFamily: font.bold, fontSize: 34, lineHeight: 44, textAlign: 'right' },
  greetingCompact: { fontSize: 27, lineHeight: 35 },
  datePill: { backgroundColor: 'rgba(255,255,255,0.75)', borderColor: 'rgba(255,255,255,0.95)', borderWidth: 1, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  dateText: { color: colors.primary, fontFamily: font.medium, fontSize: 11, lineHeight: 16 },
  demoPill: { backgroundColor: 'rgba(37,99,235,0.08)', borderRadius: radius.full, paddingHorizontal: 9, paddingVertical: 5 },
  demoPillText: { color: colors.primary, fontFamily: font.medium, fontSize: 10, lineHeight: 15 },
  subtitle: { color: '#5D6779', fontFamily: font.regular, fontSize: 15, lineHeight: 23, textAlign: 'right' },
  headerTools: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  searchBox: { width: 250, maxWidth: '100%', minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.75)', borderColor: 'rgba(116,118,134,0.35)', borderWidth: 1, borderRadius: 11 },
  searchBoxMobile: { width: '100%', height: 46 },
  searchInput: { flex: 1, padding: 0, color: colors.navy, fontFamily: font.regular, fontSize: 13, textAlign: 'right', outlineStyle: 'none' as never },
  iconButton: { width: 44, height: 44, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.77)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center', position: 'relative', shadowColor: colors.navy, shadowOpacity: 0.04, shadowRadius: 7, shadowOffset: { width: 0, height: 2 } },
  notificationBadge: { position: 'absolute', top: -5, left: -5, minWidth: 19, height: 19, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.electricBlue, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.background },
  notificationBadgeText: { color: colors.white, fontFamily: font.medium, fontSize: 9, lineHeight: 12 },
  profileButton: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.4)' },
  profileText: { alignItems: 'flex-end', gap: 1 },
  profileName: { color: colors.navy, fontFamily: font.semibold, fontSize: 12, lineHeight: 17 },
  profileRole: { color: '#6C778B', fontFamily: font.regular, fontSize: 10, lineHeight: 15 },
  avatar: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#E8F0FF', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  avatarSmall: { width: 36, height: 36, borderRadius: 13 },
  popoverAnchor: { position: 'relative', zIndex: 20 },
  popover: { position: 'absolute', top: 52, right: 0, width: 282, borderRadius: 16, padding: 14, backgroundColor: 'rgba(255,255,255,0.97)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.45)', shadowColor: colors.navy, shadowOpacity: 0.12, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 8, zIndex: 30 },
  popoverMobile: { right: -62, width: 275 },
  popoverHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E8EDF4' },
  popoverTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 14 },
  newCount: { color: colors.primary, fontFamily: font.medium, fontSize: 11 },
  notificationRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 11 },
  notificationIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.surfaceLow, alignItems: 'center', justifyContent: 'center' },
  notificationCopy: { flex: 1, alignItems: 'flex-end' },
  notificationText: { color: colors.navy, fontFamily: font.medium, fontSize: 12 },
  codeText: { color: '#69768B', fontFamily: font.mono, fontSize: 10, writingDirection: 'ltr' },
  profilePopover: { position: 'absolute', top: 52, right: 0, width: 190, borderRadius: 14, padding: 7, backgroundColor: 'rgba(255,255,255,0.98)', borderWidth: 1, borderColor: '#E5EAF2', shadowColor: colors.navy, shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8, zIndex: 30 },
  profilePopoverMobile: { right: -34, width: 185 },
  profileMenuRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 9, paddingVertical: 10 },
  profileMenuText: { color: colors.navy, fontFamily: font.medium, fontSize: 12 },
  mobileTopBar: { width: '100%', minWidth: 0, height: 66, paddingHorizontal: 16, flexDirection: 'row', direction: 'ltr', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.74)', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.9)', zIndex: 5 },
  mobileTopBarCompact: { height: 60 },
  mobileBrand: { flexDirection: 'row', direction: 'ltr', alignItems: 'center', gap: 9, flexShrink: 0 },
  mobileBrandName: { color: colors.navy, fontFamily: font.semibold, fontSize: 16 },
  mobileTopActions: { flexDirection: 'row', direction: 'ltr', alignItems: 'center', gap: 7, flexShrink: 0 },
  avatarTouch: { padding: 3 },
  section: { width: '100%', minWidth: 0, gap: 13 },
  sectionHeadingRow: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  sectionHeadingCopy: { flex: 1, minWidth: 0, alignItems: 'flex-end', gap: 4 },
  sectionTitle: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 21, lineHeight: 30, textAlign: 'right' },
  sectionSubtitle: { width: '100%', minWidth: 0, color: '#687488', fontFamily: font.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 5, borderRadius: 7 },
  textActionLabel: { color: colors.primary, fontFamily: font.medium, fontSize: 11, lineHeight: 16 },
  statsGrid: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  statsGridSingleColumn: { flexDirection: 'column' },
  actionsGrid: { width: '100%', minWidth: 0, gap: 12 },
  actionsGridDesktop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  actionShell: { minHeight: 165 },
  actionShellDesktop: { flex: 1 },
  actionCard: { flex: 1, minHeight: 164, borderRadius: 18 },
  actionCardCompact: { minHeight: 136 },
  actionPrimary: { padding: 20, borderRadius: 18, justifyContent: 'space-between', shadowColor: colors.electricBlue, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 3 },
  actionContent: { padding: 20, justifyContent: 'space-between', gap: 9 },
  actionTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actionIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#EAF1FF', alignItems: 'center', justifyContent: 'center' },
  actionIconPrimary: { backgroundColor: 'rgba(255,255,255,0.17)', borderColor: 'rgba(255,255,255,0.22)', borderWidth: 1 },
  actionTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 17, lineHeight: 24, textAlign: 'right', marginTop: 12 },
  actionTitlePrimary: { color: colors.white },
  actionDescription: { color: '#667287', fontFamily: font.regular, fontSize: 12, lineHeight: 19, textAlign: 'right' },
  actionDescriptionPrimary: { color: 'rgba(255,255,255,0.86)' },
  lowerGrid: { width: '100%', minWidth: 0, gap: 18 },
  lowerGridDesktop: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  recordsColumn: { gap: 18 },
  recordsColumnDesktop: { flex: 2.1, minWidth: 0 },
  workflowColumn: { gap: 18 },
  workflowColumnDesktop: { flex: 0.95, minWidth: 280 },
  panel: { width: '100%', minWidth: 0 },
  panelContent: { padding: 21, gap: 17 },
  panelContentCompact: { padding: 15, gap: 13 },
  tableWrap: { width: '100%', borderWidth: 1, borderColor: 'rgba(196,197,215,0.42)', borderRadius: 12, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.45)' },
  patientTableHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 43, backgroundColor: 'rgba(238,244,253,0.74)', borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.35)', paddingHorizontal: 12 },
  patientTableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 57, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.24)' },
  assessmentTableHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 43, backgroundColor: 'rgba(238,244,253,0.74)', borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.35)', paddingHorizontal: 12 },
  assessmentTableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 57, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.24)' },
  tableHeader: { color: '#606B7F', fontFamily: font.medium, fontSize: 10, lineHeight: 15, textAlign: 'right' },
  patientCodeCol: { flex: 1.05 }, patientNameCol: { flex: 1.4 }, patientDateCol: { flex: 1.25 }, patientStatusCol: { flex: 1.2 }, patientActionCol: { flex: 0.8 },
  assessmentIdCol: { flex: 1.45 }, assessmentPatientCol: { flex: 0.9 }, assessmentDateCol: { flex: 1.1 }, assessmentStatusCol: { flex: 1.05 }, assessmentActionCol: { flex: 0.9 },
  codeValue: { color: colors.primary, fontFamily: font.mono, fontSize: 11, lineHeight: 16, writingDirection: 'ltr', textAlign: 'left' },
  codeBlue: { color: colors.primary, fontFamily: font.mono, fontSize: 11, lineHeight: 16, writingDirection: 'ltr', textAlign: 'left' },
  codeMuted: { color: '#657187', fontFamily: font.mono, fontSize: 10, lineHeight: 15, writingDirection: 'ltr', textAlign: 'left' },
  patientName: { color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 19, textAlign: 'right' },
  rowAction: { color: colors.primary, fontFamily: font.semibold, fontSize: 11, lineHeight: 17, textAlign: 'right' },
  mobileRecordsList: { width: '100%', minWidth: 0, gap: 9 },
  mobileRecord: { width: '100%', minWidth: 0, padding: 13, borderRadius: 13, backgroundColor: 'rgba(238,244,253,0.61)', borderColor: 'rgba(196,197,215,0.28)', borderWidth: 1, gap: 10 },
  mobileRecordTop: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  mobilePatientName: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 14, lineHeight: 22, textAlign: 'right' },
  mobileRecordBottom: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.35)', paddingTop: 8 },
  mobileDateLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  assessmentMeta: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  assessmentMetaCell: { flex: 1, minWidth: 110, gap: 4, alignItems: 'flex-end' },
  metaLabel: { color: '#6D788A', fontFamily: font.regular, fontSize: 10 },
  mobileOpenAction: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.35)', width: '100%' },
  workflowCard: { width: '100%' },
  workflowContent: { padding: 21, gap: 19 },
  workflowTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  workflowHeadingCopy: { flex: 1, alignItems: 'flex-end', gap: 3 },
  workflowIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: colors.iceBlue, alignItems: 'center', justifyContent: 'center' },
  progressArea: { gap: 9 },
  progressTrack: { flexDirection: 'row', height: 13, borderRadius: 99, backgroundColor: colors.surfaceContainer, padding: 2, gap: 2, overflow: 'hidden' },
  progressLabels: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 5 },
  workflowBreakdown: { gap: 9 },
  workflowLine: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', paddingHorizontal: 13, paddingVertical: 11, borderRadius: 12, backgroundColor: 'rgba(238,244,253,0.65)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.92)' },
  workflowLineLabel: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  workflowDot: { width: 10, height: 10, borderRadius: 6 },
  workflowLineText: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: font.regular, fontSize: 13, lineHeight: 20 },
  workflowCount: { color: colors.navy, fontFamily: font.semibold, fontSize: 16, writingDirection: 'ltr' },
  demoFootnote: { color: '#778297', fontFamily: font.regular, fontSize: 10, lineHeight: 16, textAlign: 'right' },
  privacyCard: { width: '100%' },
  privacyContent: { padding: 20, gap: 10 },
  privacyHeading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  privacyTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 15, lineHeight: 22 },
  privacyBody: { color: '#556175', fontFamily: font.regular, fontSize: 12, lineHeight: 21, textAlign: 'right' },
  privacyRule: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.4)' },
  privacyRuleText: { color: colors.primary, fontFamily: font.medium, fontSize: 11 },
  emptyState: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 20 },
  emptyText: { color: '#6A768A', fontFamily: font.regular, fontSize: 12 },
  noticeBanner: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, backgroundColor: 'rgba(234,241,255,0.95)', borderWidth: 1, borderColor: '#CFDCFA' },
  noticeText: { flex: 1, minWidth: 0, textAlign: 'right', color: colors.navy, fontFamily: font.medium, fontSize: 12, lineHeight: 20 },
  footerNote: { textAlign: 'center', color: '#778297', fontFamily: font.regular, fontSize: 10, marginTop: -12 },
  bottomBar: { width: '100%', minHeight: 70, flexShrink: 0, paddingTop: 8, paddingHorizontal: 7, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.98)', shadowColor: colors.navy, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: -4 }, elevation: 10, zIndex: 10 },
  bottomItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  bottomIconPill: { minWidth: 45, height: 30, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  bottomIconPillActive: { backgroundColor: colors.primary },
  bottomLabel: { color: '#69768B', fontFamily: font.medium, fontSize: 9, lineHeight: 13, textAlign: 'center' },
  bottomLabelActive: { color: colors.primary },
  drawerRoot: { ...StyleSheet.absoluteFillObject, zIndex: 40, flexDirection: 'row' },
  drawerScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.28)' },
  drawerPanel: { width: 300, maxWidth: '84%', height: '100%', paddingHorizontal: 22, paddingTop: 18, paddingBottom: 20, backgroundColor: 'rgba(250,252,255,0.98)', borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.9)', shadowColor: colors.navy, shadowOpacity: 0.18, shadowRadius: 28, shadowOffset: { width: -8, height: 0 }, elevation: 14 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 22, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.35)' },
  drawerClose: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.surfaceLow, alignItems: 'center', justifyContent: 'center' },
  drawerLinks: { paddingTop: 22, gap: 5 },
  drawerFooter: { marginTop: 'auto' },
  pressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
});
