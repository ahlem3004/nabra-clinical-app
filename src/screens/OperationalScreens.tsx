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

export function SettingsScreen() {  const { width } = useWindowDimensions();
  const { preferences, setPreference } = useDemoClinicalStore();
  const [message, setMessage] = useState('');
  const isDesktop = width >= 1024;
  const persistPreference = async (key: 'locale' | 'appearance', value: 'ar' | 'fr' | 'en' | 'light' | 'dark', success: string) => { try { await setPreference(key, value as never); setMessage(success); } catch { setMessage('تعذر حفظ التفضيل على هذا الجهاز.'); } };
  const switchSetting = (label: string, value: boolean, onChange: (value: boolean) => void | Promise<void>, description: string) => <Pressable onPress={async () => { try { await onChange(!value); setMessage('تم حفظ التفضيل على هذا الجهاز.'); } catch { setMessage('تعذر حفظ التفضيل على هذا الجهاز.'); } }} style={styles.settingRow}><View style={styles.settingCopy}><Text style={styles.settingTitle}>{label}</Text><Text style={styles.helpText}>{description}</Text></View><View style={[styles.switch, value && styles.switchActive]}><View style={[styles.switchThumb, value && styles.switchThumbActive]} /></View></Pressable>;
  const languageLabels = { ar: 'العربية', fr: 'Français', en: 'English' };
  const appearanceLabels = { light: 'فاتح', dark: 'داكن' };
  return <WorkspaceShell title="الإعدادات" subtitle="تفضيلات عامة للغة والمظهر · تُحفظ على هذا الجهاز" activeKey="settings">
    <DemoNotice>تُطبّق اللغة والمظهر على جميع الشاشات وتُحفظ التفضيلات محلياً على هذا الجهاز.</DemoNotice>
    <View style={[styles.settingsGrid, isDesktop && styles.settingsGridDesktop]}>
      <View style={styles.settingsColumn}>
        <PageSection title="اللغة والمظهر"><Surface contentStyle={styles.settingsCard}>
          <ChoiceField label="لغة الواجهة" value={languageLabels[preferences.locale]} options={['العربية', 'Français', 'English']} onChange={(value) => { const locale = value === 'Français' ? 'fr' : value === 'English' ? 'en' : 'ar'; void persistPreference('locale', locale, 'تم حفظ التفضيلات على هذا الجهاز.'); }} helper="العربية RTL · Français وEnglish LTR. يتغير التطبيق بالكامل فور الاختيار." />
          <ChoiceField label="المظهر" value={appearanceLabels[preferences.appearance]} options={['فاتح', 'داكن']} onChange={(value) => { const appearance = value === 'داكن' ? 'dark' : 'light'; void persistPreference('appearance', appearance, 'تم حفظ التفضيلات على هذا الجهاز.'); }} helper="يتغير مظهر التطبيق ومكوناته المشتركة فور الاختيار." />
          <InlineNotice tone="info" text="تتغير اللغة واتجاه القراءة والمظهر فورياً في جميع الشاشات، وتبقى التفضيلات بعد إعادة فتح التطبيق." />
        </Surface></PageSection>
        <PageSection title="الموافقات والخصوصية"><Surface contentStyle={styles.settingsCard}>
          {switchSetting('تفضيل طلب توثيق موافقة التسجيل', preferences.microphoneConsentRequired, (value) => setPreference('microphoneConsentRequired', value), 'تفضيل محلي فقط؛ لا يمنح إذن ميكروفون ولا يفعّل التسجيل.')}
          {switchSetting('تذكيرات محلية (تفضيل فقط)', preferences.notifications, (value) => setPreference('notifications', value), 'يتغير التفضيل محلياً فقط؛ لا توجد جدولة أو خدمة إشعارات.')}
        </Surface></PageSection>
      </View>
      <View style={styles.settingsColumn}>
        <PageSection title="البيانات المحلية"><Surface contentStyle={styles.settingsCard}>
          <InlineNotice tone="warning" text="لا توجد قاعدة بيانات أو مزامنة. التعديلات تختفي عند إغلاق الجلسة أو إعادة تحميل التطبيق." />
          <InlineNotice tone="warning" text="النسخ الاحتياطي والتصدير غير مفعّلين؛ لا يمكن تنزيل بيانات من هذه الشاشة." />
          <InlineNotice tone="info" text="لا يوجد حساب أو تسجيل دخول؛ المصادقة وتسجيل الخروج غير مهيئين." />
        </Surface></PageSection>
        <PageSection title="حدود الاستخدام"><Surface contentStyle={styles.settingsCard}><Text style={styles.body}>• السجلات بيانات عرض تجريبية ومجهولة جزئياً.</Text><Text style={styles.body}>• لا تُدخل معلومات تعريفية أو سريرية حقيقية.</Text><Text style={styles.body}>• لا تشخيص تلقائي أو درجات أو عتبات سريرية.</Text><Text style={styles.body}>• يلزم اعتماد ومراجعة الأخصائي لكل تقرير.</Text><Text style={styles.body}>• لم يتم اختبار الواجهة على جهاز فعلي.</Text></Surface></PageSection>
      </View>
    </View>
    {message ? <InlineNotice tone={message.startsWith('تعذر') ? 'warning' : 'success'} text={message} /> : null}
  </WorkspaceShell>;
}

const styles = StyleSheet.create({
  therapyGrid: { width: '100%', minWidth: 0, gap: 24 }, therapyGridDesktop: { flexDirection: 'row', alignItems: 'flex-start' }, therapyColumn: { minWidth: 0, gap: 24 }, therapyForm: { width: '100%' }, therapyFormDesktop: { width: 'auto', flex: 1.08 }, therapyHistory: { width: '100%' }, therapyHistoryDesktop: { width: 'auto', flex: 0.92 },
  therapySection: { width: '100%', minWidth: 0, gap: 14 }, therapySectionHeading: { width: '100%', minWidth: 0, gap: 8, paddingHorizontal: 2 }, therapySectionTitle: { color: colors.navy, fontFamily: font.semibold, fontSize: 20, lineHeight: 29, textAlign: 'right' }, therapySectionDescription: { color: '#687488', fontFamily: font.regular, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  formCard: { gap: 17, padding: 18 }, fieldPair: { width: '100%', minWidth: 0, flexDirection: 'column', gap: 15 }, fieldPairDesktop: { flexDirection: 'row' }, pairedFieldDesktop: { width: 'auto', flex: 1, minWidth: 0 }, formActions: { width: '100%', minWidth: 0, gap: 13, paddingTop: 16, marginTop: 2, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.45)' }, linkedAssessment: { width: '100%', paddingTop: 2 },
  emptyCard: { minHeight: 170, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18 },
  trendCard: { gap: 14, padding: 16 }, trendRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 10 }, trendMonth: { width: 70, color: colors.navy, fontFamily: font.mono, fontSize: 10, textAlign: 'left' }, trendTrack: { flex: 1, minWidth: 0, height: 12, borderRadius: 6, backgroundColor: '#E8EEF7', overflow: 'hidden' }, trendBar: { height: '100%', borderRadius: 6, backgroundColor: colors.primary }, trendCount: { width: 54, color: '#657187', fontFamily: font.medium, fontSize: 10, textAlign: 'left' }, emptyText: { color: colors.navy, fontFamily: font.semibold, fontSize: 14, lineHeight: 21, textAlign: 'center' }, helpText: { color: '#69768A', fontFamily: font.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' },
  sessionCard: { gap: 9, padding: 16, marginBottom: 12 }, sessionHeader: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, sessionDate: { color: colors.primary, fontFamily: font.mono, fontSize: 11, lineHeight: 18 }, sessionId: { color: '#6B7689', fontFamily: font.mono, fontSize: 10, lineHeight: 17 }, sessionPatient: { width: '100%', color: colors.navy, fontFamily: font.semibold, fontSize: 13, lineHeight: 21, textAlign: 'right' }, sessionBody: { width: '100%', color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  settingsGrid: { gap: 17 }, settingsGridDesktop: { flexDirection: 'row', alignItems: 'flex-start' }, settingsColumn: { flex: 1, minWidth: 0 }, settingsCard: { gap: 14, padding: 15 }, settingRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.25)' }, settingCopy: { flex: 1, gap: 4 }, settingTitle: { color: colors.navy, fontFamily: font.medium, fontSize: 12, textAlign: 'right' }, switch: { width: 46, height: 27, borderRadius: 14, backgroundColor: '#D4DCE7', justifyContent: 'center', padding: 3 }, switchActive: { backgroundColor: colors.primary }, switchThumb: { width: 21, height: 21, borderRadius: 11, backgroundColor: colors.white, alignSelf: 'flex-start' }, switchThumbActive: { alignSelf: 'flex-end' }, body: { color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 21, textAlign: 'right' },
});
