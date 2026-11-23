import { ThemedPressable as Pressable, ThemedText as Text, ThemedView as View } from '../components/LocaleTheme';
import { useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from '../components/LocaleTheme';
import { useRouter, type Href } from 'expo-router';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { DEMO_ASSESSMENT_ID, DEFAULT_PATIENT_ID, routePaths } from '../navigation/routes';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import type { TherapySession } from '../types/clinical';
import { colors, font } from '../theme/tokens';

export function TherapyTrackingScreen() {
  const { width } = useWindowDimensions(); const router = useRouter();
  const { patients, therapySessions, addTherapySession } = useDemoClinicalStore();
  const [patientId, setPatientId] = useState(DEFAULT_PATIENT_ID);
  const [date, setDate] = useState(() => { const today = new Date(); return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`; });
  const [durationMinutes, setDuration] = useState('');
  const [goals, setGoals] = useState('');
  const [exercise, setExercise] = useState('');
  const [repetitions, setRepetitions] = useState('');
  const [notes, setNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [message, setMessage] = useState('');
  const desktop = width >= 1024;
  const monthlyTrend = useMemo(() => {
    const counts = new Map<string, number>();
    therapySessions.forEach((session) => { const key = session.date.slice(0, 7); counts.set(key, (counts.get(key) ?? 0) + 1); });
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6);
  }, [therapySessions]);
  const maxMonthlyCount = Math.max(1, ...monthlyTrend.map(([, count]) => count));
  const save = () => {
    if (!patientId || !date || !goals.trim()) { setMessage('اختر مريضاً وأدخل التاريخ وهدف الجلسة قبل الحفظ.'); return; }
    const session: Omit<TherapySession, 'id' | 'demo'> = { patientId, date, durationMinutes, goals, exercise, repetitions, notes, followUpDate, recordingConsent };
    addTherapySession(session); setMessage('أضيفت جلسة علاج تجريبية إلى ذاكرة هذه الجلسة فقط.');
    setDuration(''); setGoals(''); setExercise(''); setRepetitions(''); setNotes(''); setFollowUpDate(''); setRecordingConsent(false);
  };
  return <WorkspaceShell title="متابعة العلاج" subtitle="سجل منفصل للجلسات والأهداف العلاجية" activeKey="therapy">
    <DemoNotice>سجلات العلاج ليست تشخيصاً أو نتيجة تقييم. تحفظ هذه الواجهة بيانات تجريبية في الذاكرة فقط.</DemoNotice>
    <View style={[styles.therapyGrid, desktop && styles.therapyGridDesktop]}>
      <View style={[styles.therapyColumn, styles.therapyForm, desktop && styles.therapyFormDesktop]}>
        <TherapySection title="تسجيل جلسة علاجية" description="أدخل ما تم تنفيذه وملاحظات المختص.">
          <Surface contentStyle={styles.formCard}>
            <ChoiceField label="المريض" value={patients.find((patient) => patient.id === patientId)?.displayName ?? ''} options={patients.map((patient) => patient.displayName)} onChange={(name) => setPatientId(patients.find((patient) => patient.displayName === name)?.id ?? DEFAULT_PATIENT_ID)} />
            <View style={[styles.fieldPair, desktop && styles.fieldPairDesktop]}>
              <FormTextField containerStyle={desktop ? styles.pairedFieldDesktop : undefined} label="التاريخ" value={date} onChange={setDate} placeholder="YYYY-MM-DD" />
              <FormTextField containerStyle={desktop ? styles.pairedFieldDesktop : undefined} label="مدة الجلسة (دقيقة)" value={durationMinutes} onChange={setDuration} keyboardType="number-pad" placeholder="مثال: 45" />
            </View>
            <FormTextField label="الهدف أو المجال العلاجي" value={goals} onChange={setGoals} multiline placeholder="سجّل الهدف العلاجي المتفق عليه مع المريض..." />
            <FormTextField label="التمرين أو النشاط" value={exercise} onChange={setExercise} multiline placeholder="وصف التمرين المنفذ خلال الجلسة..." />
            <View style={[styles.fieldPair, desktop && styles.fieldPairDesktop]}>
              <FormTextField containerStyle={desktop ? styles.pairedFieldDesktop : undefined} label="عدد التكرارات أو المحاولات (اختياري)" value={repetitions} onChange={setRepetitions} placeholder="—" />
              <FormTextField containerStyle={desktop ? styles.pairedFieldDesktop : undefined} label="موعد المتابعة (اختياري)" value={followUpDate} onChange={setFollowUpDate} placeholder="YYYY-MM-DD" />
            </View>
            <FormTextField label="ملاحظات الجلسة" value={notes} onChange={setNotes} multiline placeholder="ملاحظات وصفية دون استنتاجات تشخيصية..." />
            <CheckField label="تم توثيق الموافقة قبل تسجيل صوت في نشاط علاجي" value={recordingConsent} onChange={setRecordingConsent} helper="هذه النسخة لا تسجل الصوت؛ الموافقة هنا حقل توثيقي فقط." />
            <View style={styles.formActions}>
              <ActionButton label="حفظ الجلسة محلياً" icon="content-save-outline" onPress={save} />
              {message ? <InlineNotice tone={message.startsWith('اختر') ? 'warning' : 'success'} text={message} /> : null}
            </View>
          </Surface>
        </TherapySection>
      </View>
      <View style={[styles.therapyColumn, styles.therapyHistory, desktop && styles.therapyHistoryDesktop]}>
        <TherapySection title="تواتر الجلسات المسجلة" description="عدد الجلسات التي أُدخلت محلياً حسب الشهر؛ لا يقيس التحسن العلاجي.">
          <Surface contentStyle={styles.trendCard}>
            {monthlyTrend.length === 0 ? <Text style={styles.helpText}>سيظهر ملخص التواتر بعد إضافة جلسة. لا توجد بيانات أداء علاجية مستنتجة.</Text> : monthlyTrend.map(([month, count]) => <View key={month} style={styles.trendRow}><Text style={styles.trendMonth}>{month}</Text><View style={styles.trendTrack}><View style={[styles.trendBar, { width: `${Math.max(10, count / maxMonthlyCount * 100)}%` }]} /></View><Text style={styles.trendCount}>{count} جلسة</Text></View>)}
            <InlineNotice text="هذا عرض لعدد السجلات فقط، وليس مقياساً للفعالية أو نتيجة سريرية." />
          </Surface>
        </TherapySection>
        <TherapySection title="سجل الجلسات وتطور التوثيق" description={`${therapySessions.length} جلسة أضيفت لهذه الجلسة`}>
          {therapySessions.length === 0 ? <Surface contentStyle={styles.emptyCard}><MaterialCommunityIcons name="calendar-blank-outline" size={24} color={colors.primary} /><Text style={styles.emptyText}>لا توجد جلسات أضيفت بعد.</Text><Text style={styles.helpText}>تظهر الجلسات التي تسجلها هنا فقط إلى أن تغلق التطبيق.</Text></Surface> : therapySessions.map((session) => <TherapySessionCard key={session.id} session={session} patientName={patients.find((patient) => patient.id === session.patientId)?.displayName ?? 'مريض غير معروف'} />)}
        </TherapySection>
        <View style={styles.linkedAssessment}>
          <ActionButton label="فتح التقييم المرتبط" icon="clipboard-text-outline" variant="secondary" onPress={() => router.push(routePaths.assessment(DEMO_ASSESSMENT_ID) as Href)} />
        </View>
      </View>
    </View>
  </WorkspaceShell>;
}

function TherapySection({ title, description, children }: React.PropsWithChildren<{ title: string; description: string }>) {
  return <View style={styles.therapySection}>
    <View style={styles.therapySectionHeading}>
      <Text style={styles.therapySectionTitle}>{title}</Text>
      <Text style={styles.therapySectionDescription}>{description}</Text>
    </View>
    {children}
  </View>;
}

function TherapySessionCard({ session, patientName }: { session: TherapySession; patientName: string }) {
  return <Surface contentStyle={styles.sessionCard}>
    <View style={styles.sessionHeader}><Text style={styles.sessionDate}>{session.date}</Text><Text style={styles.sessionId}>{session.id} · تجريبي</Text></View>
    <Text style={styles.sessionPatient}>{patientName}</Text>
    <Text style={styles.sessionBody}>{session.goals}</Text>
    {session.exercise ? <Text style={styles.helpText}>النشاط: {session.exercise}</Text> : null}
    {session.durationMinutes ? <Text style={styles.helpText}>المدة: {session.durationMinutes} دقيقة</Text> : null}
    {session.repetitions ? <Text style={styles.helpText}>المحاولات / التكرارات المسجلة: {session.repetitions}</Text> : null}
    {session.followUpDate ? <Text style={styles.helpText}>المتابعة المخططة: {session.followUpDate}</Text> : null}
    {session.notes ? <Text style={styles.helpText}>ملاحظات المختص: {session.notes}</Text> : null}
    <Text style={styles.helpText}>موافقة تسجيل موثقة: {session.recordingConsent ? 'نعم كحقل محلي فقط' : 'غير مسجلة'} · لا يوجد تسجيل صوتي.</Text>
  </Surface>;
}

export function SettingsScreen() {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { preferences, setPreference } = useDemoClinicalStore();
  const [message, setMessage] = useState('');
  const desktop = width >= 1024;
  const languageLabels = { ar: 'العربية (Arabic — RTL)', fr: 'Français (French)', en: 'English (الإنجليزية)' };
  const savePreference = async (key: 'locale' | 'appearance' | 'highContrast' | 'microphoneConsentRequired' | 'exportBackup' | 'notifications', value: 'ar' | 'fr' | 'en' | 'light' | 'dark' | boolean) => {
    try { await setPreference(key, value as never); setMessage('تم حفظ التفضيلات على هذا الجهاز.'); }
    catch { setMessage('تعذر حفظ التفضيل على هذا الجهاز.'); }
  };
  const preferenceRow = (label: string, value: boolean, key: 'highContrast' | 'microphoneConsentRequired' | 'exportBackup' | 'notifications', description?: string, unavailable = false) => (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: value, disabled: unavailable }} disabled={unavailable} onPress={() => void savePreference(key, !value)} style={[styles.stitchPreferenceRow, !desktop && styles.stitchMobilePreferenceRow]}>
      <View style={styles.stitchPreferenceCopy}><Text style={styles.stitchPreferenceLabel}>{label}</Text>{description ? <Text style={styles.stitchHelp}>{description}</Text> : null}</View>
      <View style={[styles.stitchCheckbox, value && styles.stitchCheckboxChecked, unavailable && styles.stitchCheckboxDisabled]}>{value && <MaterialCommunityIcons name="check" size={14} color={colors.white} />}</View>
    </Pressable>
  );
  const language = (mobile = false) => <View style={styles.stitchField}>
    <ChoiceField label={mobile ? 'اللغة (AR / FR / EN)' : 'اختيار اللغة'} value={languageLabels[preferences.locale]} options={Object.values(languageLabels)} onChange={(choice) => { const locale = choice.startsWith('Français') ? 'fr' : choice.startsWith('English') ? 'en' : 'ar'; void savePreference('locale', locale); }} />
  </View>;
  const profile = <View style={[styles.stitchProfile, !desktop && styles.stitchProfileMobile]}>
    <View style={styles.stitchAvatar}><MaterialCommunityIcons name="account" size={desktop ? 29 : 25} color={colors.primary} /></View>
    <View style={styles.stitchProfileCopy}><Text style={styles.stitchName}>{desktop ? 'د. أمينة بن يوسف (حساب تجريبي)' : 'د. أمينة بن يوسف'}</Text><Text style={styles.stitchRole}>{desktop ? 'أخصائية تقويم النطق (Orthophoniste) • ORD-ORTHO-204' : 'Orthophoniste • حساب تجريبي'}</Text></View>
    {desktop && <Pressable onPress={() => setMessage('تسجيل الخروج غير متاح: لا يوجد حساب أو نظام مصادقة موصول.')} style={styles.stitchLogout}><MaterialCommunityIcons name="logout" size={18} color="#9B353B"/><Text style={styles.stitchLogoutText}>تسجيل الخروج</Text></Pressable>}
  </View>;
  const mobileHeader = <View style={styles.stitchMobileHeader}>
    <Pressable onPress={() => router.replace(routePaths.dashboard as Href)} style={styles.stitchBack} accessibilityLabel="العودة"><MaterialCommunityIcons name="arrow-right" size={19} color={colors.navy} /></Pressable>
    <Text style={styles.stitchMobileTitle}>الإعدادات</Text><Text style={styles.stitchVersion}>v1.0.0</Text>
  </View>;
  const settingsBody = <View style={[styles.stitchStack, desktop && styles.stitchDesktopStack]}>
    {profile}
    {desktop ? <View style={styles.stitchDesktopPreferences}>
      {language()}
      <View style={styles.stitchField}><ChoiceField label="تفضيلات الواجهة" value={preferences.highContrast ? 'تباين عالٍ للقراءة السريرية' : preferences.appearance === 'dark' ? 'داكن' : 'Blue Liquid Glass (الافتراضي)'} options={['Blue Liquid Glass (الافتراضي)', 'تباين عالٍ للقراءة السريرية', 'داكن']} onChange={async (choice) => { await savePreference('appearance', choice === 'داكن' ? 'dark' : 'light'); await savePreference('highContrast', choice === 'تباين عالٍ للقراءة السريرية'); }} /></View>
      {preferenceRow('أذونات الميكروفون والتسجيل الصوتي', false, 'microphoneConsentRequired', 'غير متاح في هذا الإصدار؛ لا يطلب أذونات ولا يسجل الصوت.', true)}
      {preferenceRow('إلزامية توثيق موافقة المريض قبل التسجيل', preferences.microphoneConsentRequired, 'microphoneConsentRequired')}
      {preferenceRow('تفعيل النسخ الاحتياطي وتصدير التقارير', preferences.exportBackup, 'exportBackup', 'تفضيل محفوظ فقط؛ وظيفة النسخ الاحتياطي والتصدير غير متاحة.')}
      {preferenceRow('إشعارات المواعيد والتقارير المعلقة', preferences.notifications, 'notifications', 'تفضيل محفوظ فقط؛ لا توجد خدمة إشعارات موصولة.')}
    </View> : <View style={styles.stitchMobilePreferences}>
      {language(true)}
      {preferenceRow('أذونات الميكروفون والتسجيل', false, 'microphoneConsentRequired', 'غير متاح في هذا الإصدار؛ لا يوجد تسجيل صوتي.', true)}
      {preferenceRow('خصوصية البيانات وموافقة المريض', preferences.microphoneConsentRequired, 'microphoneConsentRequired')}
      {preferenceRow('النسخ الاحتياطي والتصدير', preferences.exportBackup, 'exportBackup', 'غير متاح؛ يُحفظ هذا التفضيل فقط.')}
      {preferenceRow('تفضيلات الإشعارات', preferences.notifications, 'notifications', 'لا توجد خدمة إشعارات موصولة.')}
    </View>}
    {!desktop && <Pressable onPress={() => setMessage('تسجيل الخروج غير متاح: لا يوجد حساب أو نظام مصادقة موصول.')} style={styles.stitchMobileLogout}><Text style={styles.stitchLogoutText}>تسجيل الخروج</Text></Pressable>}
    {desktop && <View style={styles.stitchAbout}><View style={styles.stitchAboutCopy}><Text style={styles.stitchAboutTitle}>حول تطبيق نَبْرَة (NABRA)</Text><Text style={styles.stitchHelp}>منصة دعم سريري لأخصائيي تقويم النطق في تقييم عسر التلفظ.</Text></View><Text style={styles.stitchVersionBadge}>NABRA v1.0.0</Text></View>}
    {message ? <InlineNotice tone={message.startsWith('تعذر') ? 'warning' : 'info'} text={message} /> : null}
  </View>;
  return <WorkspaceShell title="الإعدادات — Settings" subtitle="تفضيلات الحساب، اللغة، الخصوصية، والتسجيل الصوتي." activeKey="settings" hideMobilePageHeader hidePageHeading contentStyle={{ gap: desktop ? 16 : 8 }}>
    {!desktop && mobileHeader}
    {desktop && <View style={styles.stitchSaveHeader}><View><Text style={styles.stitchDesktopTitle}>الإعدادات — Settings</Text><Text style={styles.stitchHelp}>تفضيلات الحساب، اللغة، الخصوصية، والتسجيل الصوتي.</Text></View><Pressable onPress={() => setMessage('تم حفظ التفضيلات على هذا الجهاز.')} style={styles.stitchSaveButton}><MaterialCommunityIcons name="content-save-outline" size={19} color={colors.white}/><Text style={styles.stitchSaveText}>حفظ الإعدادات</Text></Pressable></View>}
    {settingsBody}
  </WorkspaceShell>;
}

const styles = StyleSheet.create({
  therapyGrid: { width: '100%', minWidth: 0, gap: 24 }, therapyGridDesktop: { flexDirection: 'row', alignItems: 'flex-start' }, therapyColumn: { minWidth: 0, gap: 24 }, therapyForm: { width: '100%' }, therapyFormDesktop: { width: 'auto', flex: 1.08 }, therapyHistory: { width: '100%' }, therapyHistoryDesktop: { width: 'auto', flex: 0.92 },
  therapySection: { width: '100%', minWidth: 0, gap: 14 }, therapySectionHeading: { width: '100%', minWidth: 0, gap: 8, paddingHorizontal: 2 }, therapySectionTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 20, lineHeight: 29, textAlign: 'right' }, therapySectionDescription: { color: '#687488', fontFamily: font.regular, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  formCard: { gap: 17, padding: 18 }, fieldPair: { width: '100%', minWidth: 0, flexDirection: 'column', gap: 15 }, fieldPairDesktop: { flexDirection: 'row' }, pairedFieldDesktop: { width: 'auto', flex: 1, minWidth: 0 }, formActions: { width: '100%', minWidth: 0, gap: 13, paddingTop: 16, marginTop: 2, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.45)' }, linkedAssessment: { width: '100%', paddingTop: 2 },
  emptyCard: { minHeight: 170, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18 },
  trendCard: { gap: 14, padding: 16 }, trendRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 10 }, trendMonth: { width: 70, color: colors.navy, fontFamily: font.mono, fontSize: 10, textAlign: 'left' }, trendTrack: { flex: 1, minWidth: 0, height: 12, borderRadius: 6, backgroundColor: '#E8EEF7', overflow: 'hidden' }, trendBar: { height: '100%', borderRadius: 6, backgroundColor: colors.primary }, trendCount: { width: 54, color: '#657187', fontFamily: font.medium, fontSize: 10, textAlign: 'left' }, emptyText: { color: colors.navy, fontFamily: font.semibold, fontSize: 14, lineHeight: 21, textAlign: 'center' }, helpText: { color: '#69768A', fontFamily: font.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' },
  sessionCard: { gap: 9, padding: 16, marginBottom: 12 }, sessionHeader: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, sessionDate: { color: colors.primary, fontFamily: font.mono, fontSize: 11, lineHeight: 18 }, sessionId: { color: '#6B7689', fontFamily: font.mono, fontSize: 10, lineHeight: 17 }, sessionPatient: { width: '100%', color: colors.navy, fontFamily: font.semibold, fontSize: 13, lineHeight: 21, textAlign: 'right' }, sessionBody: { width: '100%', color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  stitchStack: { width: '100%', minWidth: 0, gap: 14, paddingBottom: 14 }, stitchDesktopStack: { maxWidth: 896, alignSelf: 'center', gap: 16 }, stitchProfile: { width: '100%', minWidth: 0, minHeight: 94, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, padding: 20, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.86)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', shadowColor: '#0F172A', shadowOpacity: 0.035, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 }, stitchProfileMobile: { minHeight: 76, padding: 14, flexWrap: 'nowrap', gap: 12 }, stitchAvatar: { width: 56, height: 56, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 28, backgroundColor: '#E7F2FF', borderWidth: 1, borderColor: 'rgba(196,197,215,0.4)' }, stitchProfileCopy: { flex: 1, minWidth: 0, gap: 4 }, stitchName: { color: colors.navy, fontFamily: font.semibold, fontSize: 16, lineHeight: 24, textAlign: 'right' }, stitchRole: { color: '#687488', fontFamily: font.regular, fontSize: 12, lineHeight: 19, textAlign: 'right' }, stitchLogout: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#FFF3F1' }, stitchLogoutText: { color: '#9B353B', fontFamily: font.semibold, fontSize: 12 }, stitchDesktopPreferences: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 18, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.86)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', shadowColor: '#0F172A', shadowOpacity: 0.035, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 }, stitchField: { flexBasis: '48%', flexGrow: 1, minWidth: 230, gap: 5 }, stitchMobilePreferences: { width: '100%', minWidth: 0, gap: 4, padding: 14, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.86)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' }, stitchPreferenceRow: { flexBasis: '48%', flexGrow: 1, minWidth: 230, minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, borderRadius: 10, backgroundColor: 'rgba(238,244,253,0.7)' }, stitchMobilePreferenceRow: { flexBasis: 'auto', minWidth: 0, minHeight: 42, paddingHorizontal: 0, paddingVertical: 7, backgroundColor: 'transparent' }, stitchPreferenceCopy: { flex: 1, minWidth: 0, gap: 3 }, stitchPreferenceLabel: { color: colors.navy, fontFamily: font.medium, fontSize: 12, lineHeight: 19, textAlign: 'right' }, stitchHelp: { color: '#687488', fontFamily: font.regular, fontSize: 11, lineHeight: 17, textAlign: 'right' }, stitchCheckbox: { width: 19, height: 19, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1.3, borderColor: '#9AA6B7', backgroundColor: 'transparent' }, stitchCheckboxChecked: { backgroundColor: colors.primary, borderColor: colors.primary }, stitchCheckboxDisabled: { opacity: 0.55 }, stitchAbout: { width: '100%', minHeight: 80, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 18, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.86)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' }, stitchAboutCopy: { flex: 1, minWidth: 0, gap: 4 }, stitchAboutTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 15, lineHeight: 22, textAlign: 'right' }, stitchVersionBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, color: colors.primary, backgroundColor: '#E7F2FF', fontFamily: font.mono, fontSize: 11, overflow: 'hidden', writingDirection: 'ltr' }, stitchMobileLogout: { width: '100%', minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: '#FCE8E6' }, stitchMobileHeader: { width: '100%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 12, paddingHorizontal: 2 }, stitchBack: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#EEF4FD' }, stitchMobileTitle: { flex: 1, color: colors.navy, fontFamily: font.semibold, fontSize: 16, textAlign: 'right' }, stitchVersion: { color: colors.primary, fontFamily: font.mono, fontSize: 11, writingDirection: 'ltr' }, stitchSaveHeader: { width: '100%', minHeight: 76, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, padding: 16, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.82)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)' }, stitchDesktopTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 20, lineHeight: 30, textAlign: 'right' }, stitchSaveButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 17, borderRadius: 12, backgroundColor: colors.primary }, stitchSaveText: { color: colors.white, fontFamily: font.semibold, fontSize: 13 }, body: { color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 21, textAlign: 'right' },
});
