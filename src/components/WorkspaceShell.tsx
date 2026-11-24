import { ThemedPressable as Pressable, ThemedText as Text, ThemedView as View } from './LocaleTheme';
import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from './LocaleTheme';
import { ThemedLinearGradient as LinearGradient } from './LocaleTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedSafeAreaView as SafeAreaView } from './LocaleTheme';
import { useRouter, type Href } from 'expo-router';
import { BrandMark } from './BrandMark';
import { colors, font, radius, spacing } from '../theme/tokens';
import { primaryNav, routePaths } from '../navigation/routes';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
type Props = PropsWithChildren<{ title: string; subtitle?: string; activeKey?: string; backHref?: string; contentStyle?: object; printMode?: boolean; translateTitle?: boolean; hideMobilePageHeader?: boolean; hidePageHeading?: boolean }>;

export function WorkspaceShell({ children, title, subtitle, activeKey, backHref, contentStyle, printMode = false, translateTitle = true, hideMobilePageHeader = false, hidePageHeading = false }: Props) {
  const { width } = useWindowDimensions();
  const { preferences } = useDemoClinicalStore();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const desktop = width >= 1200;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const navigate = (href: string) => {
    setDrawerOpen(false);
    router.push(href as Href);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={[styles.root, { direction: preferences.locale === 'ar' ? 'rtl' : 'ltr' }, printMode && styles.printRoot]}>
        {!printMode && preferences.appearance !== 'dark' && <AmbientCanvas />}
        <View style={[styles.shell, desktop && styles.shellDesktop, printMode && styles.printShell]}>
          {!printMode && desktop && <DesktopSidebar activeKey={activeKey} navigate={navigate} />}
          <View style={styles.workspace}>
            {!printMode && !desktop && <MobileBar onMenu={() => setDrawerOpen(true)} onSearch={() => navigate(routePaths.patients)} onNotifications={() => setNotificationsOpen((open) => !open)} onProfile={() => navigate(routePaths.settings)} />}
            {!printMode && !desktop && notificationsOpen && <NoticePopover />}
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scrollContent, contentStyle, printMode ? styles.printContent : desktop ? styles.desktopContent : { paddingBottom: 24 }]}>
              {!printMode && (desktop || !hideMobilePageHeader) && <View style={styles.pageHeader}>
                {!hidePageHeading && <View style={styles.headingCopy}>
                    <View style={styles.breadcrumbRow}>
                    {backHref && <Pressable onPress={() => navigate(backHref)} style={[styles.backButton, !desktop && styles.mobileBackButton]} accessibilityLabel="العودة"><MaterialCommunityIcons name="arrow-right" size={18} color={colors.primary} /></Pressable>}
                    <Text translateText={translateTitle} style={styles.pageTitle}>{title}</Text>
                  </View>
                  {subtitle && <Text style={styles.pageSubtitle}>{subtitle}</Text>}
                </View>}
                {desktop && (
                  <View style={styles.desktopTools}>
                    <Pressable onPress={() => navigate(routePaths.patients)} style={styles.searchAction}><MaterialCommunityIcons name="magnify" size={20} color="#566276" /><Text style={styles.searchHint}>ابحث عن مريض أو تقييم</Text></Pressable>
                    <Pressable onPress={() => setNotificationsOpen((open) => !open)} style={styles.toolButton} accessibilityLabel="الإشعارات"><MaterialCommunityIcons name="bell-outline" size={20} color={colors.navy} /><View style={styles.badge}><Text style={styles.badgeText}>3</Text></View></Pressable>
                    <Pressable onPress={() => navigate(routePaths.settings)} style={styles.profileButton}><View style={styles.avatar}><MaterialCommunityIcons name="account" size={21} color={colors.primary} /></View><View style={styles.profileCopy}><Text style={styles.profileName}>مستخدم العرض</Text><Text style={styles.profileRole}>حساب تجريبي · غير موصول</Text></View><MaterialCommunityIcons name="chevron-down" size={18} color="#687488" /></Pressable>
                  </View>
                )}
              </View>}
              {!printMode && desktop && notificationsOpen && <NoticePopover />}
              {children}
            </ScrollView>
          </View>
        </View>
        {!printMode && !desktop && <MobileBottomBar activeKey={activeKey} navigate={navigate} bottomInset={insets.bottom} />}
        {!printMode && !desktop && drawerOpen && <Drawer onClose={() => setDrawerOpen(false)} activeKey={activeKey} navigate={navigate} direction={preferences.locale === 'ar' ? 'rtl' : 'ltr'} />}
      </View>
    </SafeAreaView>
  );
}

function AmbientCanvas() {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ambientCanvas]}><LinearGradient colors={['#E7F2FF', '#F7F9FF', '#EEF4FD']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} /><View style={styles.ribbonA} /><View style={styles.ribbonB} /><View style={styles.glow} /></View>;
}

function DesktopSidebar({ activeKey, navigate }: { activeKey?: string; navigate: (href: string) => void }) {
  return (
    <View style={styles.sidebar}>
      <View>
        <View style={styles.brandRow}><BrandMark /><View style={styles.localeBadge}><Text style={styles.localeText}>AR</Text></View></View>
        <View style={styles.navList}>{primaryNav.map((item) => <NavItem key={item.key} item={item} active={activeKey === item.key} onPress={() => navigate(item.href)} />)}</View>
      </View>
      <SidebarFooter navigate={navigate} />
    </View>
  );
}

function SidebarFooter({ navigate }: { navigate: (href: string) => void }) {
  return (
    <View style={styles.sidebarFoot}>
      <View style={styles.privacyBox}><View style={styles.privacyHeading}><MaterialCommunityIcons name="shield-check-outline" size={18} color={colors.primary} /><Text style={styles.privacyTitle}>بيئة عرض تجريبية</Text></View><Text style={styles.privacyCopy}>بيانات العرض تجريبية. تتطلب القياسات والتفسيرات مراجعة المختص، ولا تصدر المنصة تشخيصاً آلياً.</Text></View>
      <View style={styles.localeRow}><Text style={styles.localeCaption}>اللغة المفعلة</Text><View style={styles.localeOptions}><Text style={[styles.localeOption, styles.localeSelected]}>AR</Text><Pressable onPress={() => navigate(routePaths.settings)}><Text style={styles.localeOption}>FR</Text></Pressable><Pressable onPress={() => navigate(routePaths.settings)}><Text style={styles.localeOption}>EN</Text></Pressable></View></View>
    </View>
  );
}

function NavItem({ item, active, onPress }: { item: (typeof primaryNav)[number]; active: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={({ pressed }) => [styles.navItem, active && styles.navItemActive, pressed && styles.pressed]}>{active && <LinearGradient colors={[colors.primary, colors.electricBlue]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />}<MaterialCommunityIcons name={item.icon as IconName} size={20} color={active ? colors.white : '#566276'} /><Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>{active && <View style={styles.activeMark} />}</Pressable>;
}

function MobileBar({ onMenu, onSearch, onNotifications, onProfile }: { onMenu: () => void; onSearch: () => void; onNotifications: () => void; onProfile: () => void }) {
  return <View style={styles.mobileBar}>
    <View style={styles.mobileIdentity}><BrandMark compact /><Text style={styles.mobileWordmark}>نَبْرَة</Text></View>
    <View style={styles.mobileActions}>
      <Pressable style={styles.mobileIconButton} onPress={onSearch} accessibilityRole="button" accessibilityLabel="البحث عن مريض"><MaterialCommunityIcons name="magnify" size={20} color={colors.navy} /></Pressable>
      <Pressable style={styles.mobileIconButton} onPress={onNotifications} accessibilityRole="button" accessibilityLabel="الإشعارات"><MaterialCommunityIcons name="bell-outline" size={20} color={colors.navy} /><View style={styles.badge}><Text style={styles.badgeText}>3</Text></View></Pressable>
      <Pressable style={styles.mobileIconButton} onPress={onProfile} accessibilityRole="button" accessibilityLabel="الملف المهني"><MaterialCommunityIcons name="account" size={20} color={colors.navy} /></Pressable>
      <Pressable style={styles.mobileIconButton} onPress={onMenu} accessibilityRole="button" accessibilityLabel="فتح القائمة"><MaterialCommunityIcons name="menu" size={21} color={colors.navy} /></Pressable>
    </View>
  </View>;
}

function MobileBottomBar({ activeKey, navigate, bottomInset }: { activeKey?: string; navigate: (href: string) => void; bottomInset: number }) {
  const tabs = [primaryNav[0], primaryNav[1], primaryNav[2], primaryNav[4]];
  return <View style={[styles.bottomBar, { paddingBottom: Math.max(8, bottomInset) }]}>{tabs.map((item) => { const selected = activeKey === item.key; const label = item.key === 'dashboard' ? 'الرئيسية' : item.key === 'assessments' ? 'التقييمات' : item.key === 'reports' ? 'التقارير' : item.label; return <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }} onPress={() => navigate(item.href)} style={styles.bottomItem}><View style={[styles.bottomIconWrap, selected && styles.bottomIconActive]}><MaterialCommunityIcons name={item.icon as IconName} size={20} color={selected ? colors.primary : '#69768B'} /></View><Text numberOfLines={1} style={[styles.bottomLabel, selected && styles.bottomLabelActive]}>{label}</Text></Pressable>; })}</View>;
}

function Drawer({ onClose, activeKey, navigate, direction }: { onClose: () => void; activeKey?: string; navigate: (href: string) => void; direction: 'rtl' | 'ltr' }) {
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(340, width * 0.84);
  const slideX = useRef(new Animated.Value(panelWidth)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  useEffect(() => {
    slideX.setValue(panelWidth);
    backdropOpacity.setValue(0);
    closing.current = false;
    Animated.parallel([
      Animated.timing(slideX, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
    return () => { slideX.stopAnimation(); backdropOpacity.stopAnimation(); };
  }, [backdropOpacity, panelWidth, slideX]);

  const closeDrawer = (afterClose?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    Animated.parallel([
      Animated.timing(slideX, { toValue: panelWidth, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) {
        onClose();
        afterClose?.();
      }
    });
  };

  return <View style={styles.drawerRoot}>
    <Animated.View pointerEvents="box-none" style={[styles.drawerScrim, { opacity: backdropOpacity }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => closeDrawer()} accessibilityLabel="إغلاق القائمة" />
    </Animated.View>
    <Animated.View style={[styles.drawerPanel, { width: panelWidth, direction, transform: [{ translateX: slideX }] }]}>
      <View style={styles.drawerHeader}><BrandMark /><Pressable onPress={() => closeDrawer()} style={styles.mobileCloseButton} accessibilityRole="button" accessibilityLabel="إغلاق القائمة"><MaterialCommunityIcons name="close" size={21} color={colors.navy} /></Pressable></View>
      <View style={styles.drawerLinks}>{primaryNav.map((item) => <NavItem key={item.key} item={item} active={activeKey === item.key} onPress={() => closeDrawer(() => navigate(item.href))} />)}</View>
      <View style={styles.drawerFooter}><SidebarFooter navigate={(href) => closeDrawer(() => navigate(href))} /></View>
    </Animated.View>
  </View>;
}

function NoticePopover() {
  return <View style={styles.noticePopover}><Text style={styles.noticeTitle}>تنبيهات عرض تجريبية · 3</Text><Text style={styles.noticeText}>تم حفظ مسودة العرض · ASM-2026-104</Text><Text style={styles.noticeText}>تذكير بمراجعة ملف تجريبي · PAT-002</Text></View>;
}

export function PageSection({ title, subtitle, children, style }: PropsWithChildren<{ title: string; subtitle?: string; style?: object }>) {
  return <View style={[styles.section, style]}><View style={styles.sectionHeader}><View style={styles.sectionHeaderText}><Text style={styles.sectionTitle}>{title}</Text>{subtitle && <Text style={styles.sectionSubtitle}>{subtitle}</Text>}</View></View>{children}</View>;
}

export function Surface({ children, style, contentStyle }: PropsWithChildren<{ style?: object; contentStyle?: object }>) {
  return <View style={[styles.surface, style]}><View style={[styles.surfaceContent, contentStyle]}>{children}</View></View>;
}

export function DemoNotice({ children = 'بيانات تجريبية — لا تمثل ملفاً أو نتيجة سريرية حقيقية.' }: PropsWithChildren) {
  return <View style={styles.demoNotice}><MaterialCommunityIcons name="information-outline" size={17} color={colors.primary} /><Text style={styles.demoText}>{children}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, width: '100%', minWidth: 0, backgroundColor: colors.background },
  root: { flex: 1, width: '100%', minWidth: 0, backgroundColor: colors.background, direction: 'rtl' },
  printRoot: { backgroundColor: '#FFFFFF' },
  printShell: { flex: 1 },
  ambientCanvas: { overflow: 'hidden' },
  printContent: { flexGrow: 1, width: '100%', maxWidth: 900, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 12, backgroundColor: '#FFFFFF' },
  shell: { flex: 1, width: '100%', minWidth: 0 },
  shellDesktop: { flexDirection: 'row' },
  workspace: { flex: 1, minWidth: 0 },
  ribbonA: { position: 'absolute', top: -95, left: -30, width: '115%', height: 170, borderRadius: 120, backgroundColor: 'rgba(56,189,248,0.08)', transform: [{ rotate: '-6deg' }] },
  ribbonB: { position: 'absolute', bottom: 30, right: -120, width: '120%', height: 150, borderRadius: 140, backgroundColor: 'rgba(37,99,235,0.05)', transform: [{ rotate: '-8deg' }] },
  glow: { position: 'absolute', width: 260, height: 260, top: 80, right: -120, borderRadius: 140, backgroundColor: 'rgba(56,189,248,0.05)' },
  sidebar: { width: 272, paddingHorizontal: 24, paddingTop: 26, paddingBottom: 22, backgroundColor: 'rgba(255,255,255,0.76)', borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.9)', shadowColor: colors.navy, shadowOpacity: 0.05, shadowRadius: 18, shadowOffset: { width: 0, height: 3 }, elevation: 2, justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 30 },
  localeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.iceBlue },
  localeText: { color: colors.primary, fontFamily: font.medium, fontSize: 10 },
  navList: { gap: 5 },
  navItem: { minHeight: 48, position: 'relative', overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 13, borderRadius: 12 },
  navItemActive: { shadowColor: colors.electricBlue, shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  navText: { flex: 1, color: '#566276', textAlign: 'right', fontFamily: font.medium, fontSize: 13, lineHeight: 20 },
  navTextActive: { color: colors.white },
  activeMark: { width: 3, height: 20, borderRadius: 3, backgroundColor: colors.white },
  sidebarFoot: { paddingTop: 19, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.4)', gap: 16 },
  privacyBox: { padding: 13, borderRadius: 15, backgroundColor: 'rgba(238,244,253,0.8)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)', gap: 8 },
  privacyHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  privacyTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 12 },
  privacyCopy: { color: '#596579', fontFamily: font.regular, fontSize: 10, lineHeight: 17, textAlign: 'right' },
  localeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  localeCaption: { color: '#687488', fontFamily: font.medium, fontSize: 10 },
  localeOptions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  localeOption: { color: '#69768B', fontFamily: font.mono, fontSize: 10, paddingHorizontal: 5, paddingVertical: 4 },
  localeSelected: { color: colors.white, backgroundColor: colors.primary, borderRadius: 5 },
  scrollContent: { flexGrow: 1, width: '100%', minWidth: 0, alignSelf: 'stretch', gap: spacing.section, paddingHorizontal: 16, paddingTop: 16 },
  desktopContent: { paddingHorizontal: 32, paddingTop: 28, paddingBottom: 40, width: '100%', minWidth: 0, maxWidth: 1680, alignSelf: 'center' },
  pageHeader: { width: '100%', minWidth: 0, minHeight: 70, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16, zIndex: 4 },
  headingCopy: { flex: 1, minWidth: 0, alignItems: 'stretch', gap: 8 },
  breadcrumbRow: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  backButton: { width: 36, height: 36, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' },
  mobileBackButton: { width: 44, height: 44 },
  pageTitle: { maxWidth: '100%', flexShrink: 1, minWidth: 0, color: colors.ink, fontFamily: font.bold, fontSize: 28, lineHeight: 38, textAlign: 'right' },
  pageSubtitle: { width: '100%', minWidth: 0, color: '#5D6779', fontFamily: font.regular, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  desktopTools: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 11 },
  searchAction: { width: 245, maxWidth: '100%', minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.75)', borderWidth: 1, borderColor: 'rgba(116,118,134,0.35)' },
  searchHint: { color: '#778297', flex: 1, textAlign: 'right', fontFamily: font.regular, fontSize: 12 },
  toolButton: { width: 43, height: 43, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', position: 'relative' },
  badge: { position: 'absolute', top: -4, left: -4, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: colors.electricBlue, borderWidth: 2, borderColor: colors.background },
  badgeText: { color: colors.white, fontFamily: font.medium, fontSize: 8 },
  profileButton: { maxWidth: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.55)' },
  avatar: { width: 37, height: 37, borderRadius: 14, backgroundColor: '#E8F0FF', alignItems: 'center', justifyContent: 'center' },
  profileCopy: { minWidth: 0, alignItems: 'flex-start' },
  profileName: { maxWidth: '100%', color: colors.navy, fontFamily: font.semibold, fontSize: 11, lineHeight: 16 },
  profileRole: { maxWidth: '100%', color: '#69768B', fontFamily: font.regular, fontSize: 9, lineHeight: 14 },
  mobileBar: { minHeight: 64, paddingHorizontal: 16, flexDirection: 'row', direction: 'ltr', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.82)', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.92)', zIndex: 5 },
  mobileIdentity: { flexDirection: 'row', direction: 'ltr', alignItems: 'center', gap: 9, flexShrink: 0 },
  mobileWordmark: { color: colors.navy, fontFamily: font.semibold, fontSize: 16 },
  mobileActions: { flexDirection: 'row', direction: 'ltr', gap: 8, flexShrink: 0 },
  mobileIconButton: { width: 44, height: 44, flexShrink: 0, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center', position: 'relative' },
  bottomBar: { width: '100%', minHeight: 69, flexShrink: 0, paddingHorizontal: 8, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.95)', shadowColor: colors.navy, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 8, zIndex: 8 },
  bottomItem: { flex: 1, alignItems: 'center', gap: 2 },
  bottomIconWrap: { width: 45, height: 30, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  bottomIconActive: { backgroundColor: colors.iceBlue },
  bottomLabel: { color: '#69768B', fontFamily: font.medium, fontSize: 9 },
  bottomLabelActive: { color: colors.primary },
  drawerRoot: { ...StyleSheet.absoluteFillObject, zIndex: 30 },
  drawerScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.3)' },
  drawerPanel: { position: 'absolute', top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(250,252,255,0.98)', paddingHorizontal: 20, paddingTop: 19, paddingBottom: 20, borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.9)', shadowColor: colors.navy, shadowOpacity: 0.16, shadowRadius: 26, shadowOffset: { width: -6, height: 0 }, elevation: 12 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.35)' },
  mobileCloseButton: { width: 44, height: 44, borderRadius: 11, backgroundColor: colors.iceBlue, alignItems: 'center', justifyContent: 'center' },
  drawerLinks: { paddingTop: 19, gap: 5 },
  drawerFooter: { marginTop: 'auto' },
  noticePopover: { position: 'absolute', top: 56, left: 14, zIndex: 15, width: 290, padding: 14, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.97)', borderWidth: 1, borderColor: colors.outline, gap: 8, shadowColor: colors.navy, shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  noticeTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 12, textAlign: 'right' },
  noticeText: { color: '#566276', fontFamily: font.regular, fontSize: 11, textAlign: 'right' },
  section: { width: '100%', minWidth: 0, gap: 16 },
  sectionHeader: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  sectionHeaderText: { flex: 1, minWidth: 0, alignItems: 'stretch', gap: 8 },
  sectionTitle: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 20, lineHeight: 30, textAlign: 'right' },
  sectionSubtitle: { width: '100%', minWidth: 0, color: '#687488', fontFamily: font.regular, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  surface: { width: '100%', minWidth: 0, borderRadius: radius.card, borderWidth: 1, borderColor: 'rgba(255,255,255,0.92)', backgroundColor: 'rgba(255,255,255,0.76)', shadowColor: colors.navy, shadowOpacity: 0.055, shadowRadius: 16, shadowOffset: { width: 0, height: 7 }, elevation: 2 },
  surfaceContent: { width: '100%', minWidth: 0, padding: 18, gap: 14 },
  demoNotice: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10, backgroundColor: 'rgba(234,241,255,0.9)', borderWidth: 1, borderColor: '#CFDCFA' },
  demoText: { color: colors.primary, flex: 1, minWidth: 0, textAlign: 'right', fontFamily: font.medium, fontSize: 11, lineHeight: 19 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
});
