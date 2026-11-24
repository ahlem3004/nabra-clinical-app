import { ThemedPressable as Pressable, ThemedText as Text, ThemedView as View } from '../components/LocaleTheme';
import { useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from '../components/LocaleTheme';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import type { PatientFormValues, PatientRecord } from '../types/clinical';
import { DEFAULT_PATIENT_ID, DEMO_ASSESSMENT_ID, routePaths } from '../navigation/routes';
import { colors, font, radius, spacing } from '../theme/tokens';

const EMPTY_FORM: PatientFormValues = {
  displayName: '', birthDate: '', sex: 'unspecified', phone: '', email: '', address: '', consultReason: '', referralReason: '', medicalHistory: '', priorConditions: '', medications: '', neurologicalHistory: '', knownDiagnosis: '', knownLesionLocation: '', specialistNotes: '', audioConsent: false, clinicalDataConsent: false,
};

export function PatientDirectoryScreen() {
  const { patients, assessments } = useDemoClinicalStore();
  const { width } = useWindowDimensions();
  const desktop = width >= 1200;
  const tablet = width >= 700;
  const router = useRouter();
  const { saved, draft } = useLocalSearchParams<{ saved?: string; draft?: string }>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('جميع الحالات');
  const [period, setPeriod] = useState('جميع التواريخ');
  const filtered = useMemo(() => patients.filter((patient) => {
    const haystack = `${patient.id} ${patient.displayName}`.toLocaleLowerCase();
    const matchesQuery = haystack.includes(query.trim().toLocaleLowerCase());
    const matchesStatus = status === 'جميع الحالات' || (status === 'نشط' ? patient.active : status === 'غير نشط' ? !patient.active : assessments.some((a) => a.patientId === patient.id && a.status === 'draft'));
    const matchesPeriod = period === 'جميع التواريخ' || (period === 'هذا الأسبوع' ? patient.lastActivity >= '2026-11-16' : period === 'هذا الشهر' ? patient.lastActivity.startsWith('2026-11') : patient.lastActivity >= '2026-08-21');
    return matchesQuery && matchesStatus && matchesPeriod;
  }), [patients, assessments, period, query, status]);

  return (
    <WorkspaceShell title="المرضى" subtitle="إدارة الملفات السريرية التجريبية والبحث فيها" activeKey="patients">
      <DemoNotice>كل السجلات المعروضة بيانات تجريبية. لا تُدخل بيانات مرضى حقيقية في هذا النموذج المحلي.</DemoNotice>
      {typeof saved === 'string' && <InlineNotice tone="success" text={`${draft === '1' ? 'حُفظت مسودة' : 'حُفظ الملف محلياً'} · ${saved} · مؤقت لهذه الجلسة فقط.`} />}
      <PageSection title="البحث والتصفية" subtitle="ابحث بالاسم أو الرمز، ثم اختر حالة الملف والفترة.">
        <Surface contentStyle={styles.filters}>
          <FormTextField label="بحث" value={query} onChange={setQuery} placeholder="ابحث عن مريض بالاسم أو الرمز" />
          <View style={[styles.filterPair, tablet && styles.filterPairDesktop]}>
            <ChoiceField label="حالة الملف" value={status} options={['جميع الحالات', 'نشط', 'غير نشط', 'مسودة']} onChange={setStatus} />
            <ChoiceField label="تاريخ التسجيل" value={period} options={['جميع التواريخ', 'هذا الأسبوع', 'هذا الشهر', 'آخر 3 أشهر']} onChange={setPeriod} />
          </View>
          <ActionButton label="إضافة مريض جديد" icon="account-plus-outline" onPress={() => router.push(routePaths.addPatient as Href)} />
        </Surface>
      </PageSection>
      <PageSection title="سجل المرضى" subtitle={`${filtered.length} ملف · بيانات تجريبية`}>
        {desktop ? <DirectoryTable rows={filtered} onOpen={(id) => router.push(routePaths.patient(id) as Href)} /> : <View style={styles.patientCards}>{filtered.map((patient) => <PatientDirectoryCard key={patient.id} patient={patient} tablet={tablet} onOpen={() => router.push(routePaths.patient(patient.id) as Href)} />)}</View>}
        {filtered.length === 0 && <EmptyResults />}
      </PageSection>
    </WorkspaceShell>
  );
}

function DirectoryTable({ rows, onOpen }: { rows: PatientRecord[]; onOpen: (id: string) => void }) {
  const { assessments } = useDemoClinicalStore();
  return <Surface contentStyle={styles.tableSurface}><View style={styles.tableHeader}><Text style={[styles.th, styles.idCol]}>رمز المريض</Text><Text style={[styles.th, styles.nameCol]}>اسم المريض</Text><Text style={[styles.th, styles.dateCol]}>تاريخ الميلاد</Text><Text style={[styles.th, styles.dateCol]}>تاريخ آخر تقييم</Text><Text style={[styles.th, styles.statusCol]}>حالة الملف</Text><Text style={[styles.th, styles.actionCol]}>الإجراء</Text></View>{rows.map((patient) => { const last = assessments.find((item) => item.patientId === patient.id); return <View key={patient.id} style={styles.tableRow}><Text style={[styles.code, styles.idCol]}>{patient.id}</Text><Text translateText={false} numberOfLines={1} style={[styles.name, styles.nameCol]}>{patient.displayName}</Text><Text style={[styles.date, styles.dateCol]}>{patient.birthDate || '—'}</Text><Text style={[styles.date, styles.dateCol]}>{last?.date ?? '—'}</Text><Text style={[styles.fileState, styles.statusCol]}>{patient.active ? 'نشط' : 'غير نشط'}</Text><Pressable onPress={() => onOpen(patient.id)} style={styles.actionCol}><Text style={styles.link}>عرض الملف</Text></Pressable></View>; })}</Surface>;
}

function PatientDirectoryCard({ patient, onOpen, tablet = false }: { patient: PatientRecord; onOpen: () => void; tablet?: boolean }) {
  const { assessments } = useDemoClinicalStore();
  const status = assessments.find((item) => item.patientId === patient.id)?.status;
  return <Surface style={tablet ? styles.patientCardTablet : undefined} contentStyle={styles.patientCard}><View style={styles.patientCardTop}><Text style={styles.code}>{patient.id}</Text><Text style={[styles.fileState, !patient.active && styles.inactive]}>{patient.active ? 'نشط' : 'غير نشط'}</Text></View><Text translateText={false} style={styles.patientName}>{patient.displayName}</Text><View style={styles.patientMeta}><Text style={styles.metaText}>تاريخ الميلاد</Text><Text style={styles.date}>{patient.birthDate || '—'}</Text></View><View style={styles.patientMeta}><Text style={styles.metaText}>آخر تقييم</Text>{status ? <ClinicalStatusBadge status={status} /> : <Text style={styles.metaText}>لا يوجد تقييم</Text>}</View><ActionButton label="عرض الملف" icon="arrow-left" variant="quiet" onPress={onOpen} /></Surface>;
}

export function PatientProfileScreen({ patientId = DEFAULT_PATIENT_ID }: { patientId?: string }) {
  const { patients, assessments, updatePatient, createAssessment } = useDemoClinicalStore();
  const { width } = useWindowDimensions();
  const desktop = width >= 1200;
  const patient = patients.find((item) => item.id === patientId) ?? patients[0];
  const router = useRouter();
  const patientAssessments = assessments.filter((item) => item.patientId === patient.id);
  const goEdit = () => router.push(`/patients/new?patientId=${encodeURIComponent(patient.id)}` as Href);
  const startAssessment = () => { const existing = patientAssessments[0]; const record = existing ?? createAssessment(patient.id); router.push(routePaths.assessment(record.id) as Href); };
  return (
    <WorkspaceShell title={patient.displayName} translateTitle={false} subtitle={`ملف طبي · ${patient.id} · عرض توضيحي`} activeKey="patients" backHref={routePaths.patients}>
      <DemoNotice>ملف تجريبي مجهول الهوية. التشخيص وموقع الإصابة لا يُستنتجان من بيانات الصوت.</DemoNotice>
      <View style={styles.profileActions}><ActionButton label="تعديل الملف" icon="pencil-outline" variant="secondary" onPress={goEdit} /><ActionButton label="بدء تقييم سريري" icon="microphone-outline" onPress={startAssessment} /></View>
      <PageSection title="بيانات المريض والسيرة السريرية">
        <View style={[styles.profileGrid, desktop && styles.profileGridDesktop]}>
          <Surface style={desktop ? styles.detailSurfaceDesktop : undefined} contentStyle={styles.detailCard}><Text style={styles.detailTitle}>المعلومات الشخصية</Text><Detail label="رمز المريض" value={patient.id} code /><Detail label="الاسم" value={patient.displayName} /><Detail label="تاريخ الميلاد" value={patient.birthDate || '—'} code /><Detail label="الجنس" value={sexLabel(patient.sex)} /><Detail label="الهاتف" value={patient.phone || 'غير مسجل'} /><Detail label="البريد الإلكتروني" value={patient.email || 'غير مسجل'} /><Detail label="العنوان" value={patient.address || 'غير مسجل'} /></Surface>
          <Surface style={desktop ? styles.detailSurfaceDesktop : undefined} contentStyle={styles.detailCard}><Text style={styles.detailTitle}>سبب الاستشارة والإحالة</Text><Detail label="سبب الاستشارة" value={patient.consultReason || 'غير مسجل'} /><Detail label="سبب الإحالة" value={patient.referralReason || 'غير مسجل'} /></Surface>
          <Surface style={desktop ? styles.detailSurfaceDesktop : undefined} contentStyle={styles.detailCard}><Text style={styles.detailTitle}>التاريخ الطبي</Text><Detail label="التاريخ الطبي" value={patient.medicalHistory || 'غير متوفر'} /><Detail label="الأمراض السابقة" value={patient.priorConditions || 'غير متوفر'} /><Detail label="الأدوية والمعلومات الإضافية" value={patient.medications || 'غير متوفر'} /></Surface>
          <Surface style={desktop ? styles.detailSurfaceDesktop : undefined} contentStyle={styles.detailCard}><Text style={styles.detailTitle}>التاريخ العصبي</Text><Detail label="التاريخ العصبي" value={patient.neurologicalHistory || 'غير متوفر'} /><Detail label="تشخيص طبي موثق مسبقاً" value={patient.knownDiagnosis || 'غير مسجل'} /><Detail label="موقع إصابة موثق مسبقاً" value={patient.knownLesionLocation || 'غير مسجل'} /><Text style={styles.caution}>هذه البيانات تُعرض كما وثقها المختص أو الطبيب المحيل؛ لا تُستنتج تلقائياً.</Text></Surface>
          <Surface style={desktop ? styles.detailSurfaceDesktop : undefined} contentStyle={styles.detailCard}><Text style={styles.detailTitle}>ملاحظات المختص</Text><Text style={styles.longValue}>{patient.specialistNotes || 'لا توجد ملاحظات مسجلة.'}</Text></Surface>
        </View>
      </PageSection>
      <PageSection title="سجل التقييمات السريرية">
        {patientAssessments.length ? patientAssessments.map((assessment) => <Pressable key={assessment.id} onPress={() => router.push(routePaths.assessment(assessment.id) as Href)} style={styles.historyRow}><Text style={styles.code}>{assessment.id}</Text><Text style={styles.date}>{assessment.date}</Text><ClinicalStatusBadge status={assessment.status} /><Text style={styles.link}>عرض التقييم</Text></Pressable>) : <EmptyResults label="لا توجد تقييمات سريرية مسجلة لهذا الملف." />}
      </PageSection>
      <View style={styles.profileGrid}>
        <PageSection title="التسجيلات الصوتية"><Surface contentStyle={styles.emptySurface}><MaterialCommunityIcons name="microphone-off" size={23} color="#7A8799" /><Text style={styles.muted}>لا توجد تسجيلات صوتية مرتبطة بهذا الملف.</Text><Text style={styles.helper}>يتطلب التسجيل موافقة موثقة وخدمة تسجيل مفعلة.</Text></Surface></PageSection>
        <PageSection title="التقارير السريرية"><Surface contentStyle={styles.emptySurface}><Text style={styles.muted}>لا توجد تقارير معتمدة متاحة للعرض.</Text><ActionButton label="فتح معاينة التقرير" icon="file-document-outline" variant="secondary" onPress={() => router.push(routePaths.report(patientAssessments[0]?.id ?? DEMO_ASSESSMENT_ID) as Href)} /></Surface></PageSection>
      </View>
      <PageSection title="المتابعة السريرية"><Surface contentStyle={styles.emptySurface}><Text style={styles.muted}>المتابعة العلاجية منفصلة عن النتائج التشخيصية.</Text><ActionButton label="عرض متابعة العلاج" icon="trending-up" variant="secondary" onPress={() => router.push(routePaths.therapy as Href)} /></Surface></PageSection>
    </WorkspaceShell>
  );
}

function Detail({ label, value, code = false }: { label: string; value: string; code?: boolean }) { return <View style={styles.detailRow}><Text style={styles.detailLabel}>{label}</Text><Text style={[styles.detailValue, code && styles.code]}>{value}</Text></View>; }

function sexLabel(sex: PatientRecord['sex']) { return sex === 'female' ? 'أنثى' : sex === 'male' ? 'ذكر' : 'غير محدد'; }

export function AddPatientScreen({ patientId }: { patientId?: string }) {
  const { patients, addPatient, updatePatient } = useDemoClinicalStore();
  const { width } = useWindowDimensions();
  const desktop = width >= 1200;
  const router = useRouter();
  const editing = Boolean(patientId);
  const oldPatient = patients.find((item) => item.id === patientId);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<PatientFormValues>(() => oldPatient ? formFromPatient(oldPatient) : EMPTY_FORM);
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');
  const patch = <K extends keyof PatientFormValues>(key: K, value: PatientFormValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const steps = ['المعلومات الشخصية', 'المعلومات الطبية', 'المعلومات العصبية', 'الموافقة والخصوصية', 'مراجعة المعلومات'];
  const save = (asDraft: boolean) => {
    if (step < 4 && !asDraft) return setStep(4);
    if (!asDraft && (!values.displayName.trim() || !values.birthDate.trim() || values.sex === 'unspecified' || !values.consultReason.trim() || !values.clinicalDataConsent || !confirmed)) {
      setFeedback('أكمل الحقول الإلزامية وراجع المعلومات قبل الحفظ.'); return;
    }
    if (!asDraft && !values.audioConsent) {
      // Audio consent is optional; it is deliberately not required to create a patient file.
    }
    let savedPatientId = patientId ?? '';
    if (editing && patientId) updatePatient(patientId, values);
    else {
      const created = addPatient(values);
      savedPatientId = created.id;
      if (asDraft) updatePatient(created.id, { active: false });
    }
    router.replace(`${routePaths.patients}?saved=${encodeURIComponent(savedPatientId)}&draft=${asDraft ? '1' : '0'}` as Href);
  };
  const validStep = () => {
    if (step === 0 && (!values.displayName.trim() || !values.birthDate.trim() || values.sex === 'unspecified')) {
      setFeedback('أدخل الاسم وتاريخ الميلاد والجنس للمتابعة.'); return false;
    }
    if (step === 1 && !values.consultReason.trim()) { setFeedback('أدخل سبب الاستشارة للمتابعة.'); return false; }
    setFeedback(''); return true;
  };

  return (
    <WorkspaceShell title={editing ? 'تعديل ملف المريض' : 'إضافة مريض جديد'} subtitle="نموذج محلي تجريبي · لا يتصل بقاعدة بيانات" activeKey="patients" backHref={routePaths.patients}>
      <DemoNotice>استخدم بيانات تجريبية فقط. تسجيل الصوت اختياري ويظل معطلاً حتى توثيق الموافقة وتفعيل خدمة تسجيل فعلية.</DemoNotice>
      <Surface contentStyle={styles.wizardSurface}>
        <View style={styles.stepper}>{steps.map((name, index) => <Pressable key={name} onPress={() => { if (index <= step || validStep()) setStep(index); }} style={styles.stepItem}><View style={[styles.stepNumber, index === step && styles.stepActive, index < step && styles.stepDone]}><Text style={[styles.stepNumberText, (index === step || index < step) && styles.stepNumberTextActive]}>{index + 1}</Text></View>{width >= 700 && <Text style={[styles.stepText, index === step && styles.stepTextActive]}>{name}</Text>}</Pressable>)}</View>
        {feedback ? <InlineNotice text={feedback} tone="warning" /> : null}
        {step === 0 && <View style={[styles.formGrid, desktop && styles.formGridDesktop] }><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="الاسم الكامل" required value={values.displayName} onChange={(v) => patch('displayName', v)} placeholder="مثال: كريم بن علي (بيانات تجريبية)" /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="رمز المريض (تلقائي)" value={editing ? patientId ?? '' : 'يُنشأ عند الحفظ'} onChange={() => undefined} editable={false} /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="تاريخ الميلاد" required value={values.birthDate} onChange={(v) => patch('birthDate', v)} placeholder="YYYY-MM-DD" /><ChoiceField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="الجنس" required value={sexLabel(values.sex)} options={['أنثى', 'ذكر']} onChange={(v) => patch('sex', v === 'أنثى' ? 'female' : 'male')} /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="رقم الهاتف (اختياري)" value={values.phone} onChange={(v) => patch('phone', v)} placeholder="+212 600 000 000" keyboardType="phone-pad" /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="البريد الإلكتروني (اختياري)" value={values.email} onChange={(v) => patch('email', v)} placeholder="patient.demo@nabra.clinical" keyboardType="email-address" /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="العنوان (اختياري)" value={values.address} onChange={(v) => patch('address', v)} placeholder="مثال: الحي، المدينة (عنوان تجريبي)" /></View>}
        {step === 1 && <View style={[styles.formGrid, desktop && styles.formGridDesktop] }><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="سبب الاستشارة" required value={values.consultReason} onChange={(v) => patch('consultReason', v)} multiline placeholder="مثال: صعوبة في وضوح الكلام والتحكم بالنفس أثناء الحديث منذ ثلاثة أشهر." /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="التاريخ الطبي" value={values.medicalHistory} onChange={(v) => patch('medicalHistory', v)} multiline placeholder="الحالات الصحية المزمنة أو المتابعات الطبية الحالية إن وجدت." /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="الأمراض السابقة" value={values.priorConditions} onChange={(v) => patch('priorConditions', v)} multiline placeholder="الأمراض أو العمليات الجراحية السابقة ذات الصلة بالنطق أو البلع." /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="الأدوية والمعلومات الطبية الإضافية (اختياري)" value={values.medications} onChange={(v) => patch('medications', v)} multiline placeholder="الأدوية المنتظمة، المعينات السمعية أو البصرية، أو أي حساسية موثقة." /></View>}
        {step === 2 && <View style={[styles.formGrid, desktop && styles.formGridDesktop] }><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="سبب الإحالة" value={values.referralReason} onChange={(v) => patch('referralReason', v)} placeholder="مثال: إحالة موثقة من الطبيب المحيل." /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="التاريخ العصبي" value={values.neurologicalHistory} onChange={(v) => patch('neurologicalHistory', v)} multiline placeholder="الأحداث العصبية الموثقة وتاريخ حدوثها إن توفرت." /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="تشخيص طبي موثق مسبقاً (اختياري)" value={values.knownDiagnosis} onChange={(v) => patch('knownDiagnosis', v)} placeholder="أدخل التشخيص الذي وثقه الطبيب المحيل فقط" helper="لا يُستنتج التشخيص من نتائج الصوت." /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="موقع إصابة موثق مسبقاً (اختياري)" value={values.knownLesionLocation} onChange={(v) => patch('knownLesionLocation', v)} placeholder="الموقع كما ورد في تقرير طبي موثق (إن وجد)" helper="لا تُستنتج مواضع الإصابة من التقييم الصوتي." /><FormTextField containerStyle={desktop ? styles.formFieldDesktop : undefined} label="ملاحظات المختص" value={values.specialistNotes} onChange={(v) => patch('specialistNotes', v)} multiline placeholder="ملاحظات مهنية توثيقية..." /></View>}
        {step === 3 && <View style={styles.consentStack}><View style={styles.consentCard}><Text style={styles.detailTitle}>الموافقة على التسجيل الصوتي</Text><CheckField label="الموافقة على التسجيل الصوتي تسمح بتسجيل عينات صوتية أثناء جلسات تقييم النطق فقط." value={values.audioConsent} onChange={(v) => patch('audioConsent', v)} helper="حقل توثيقي فقط؛ التسجيل الصوتي غير مفعّل في هذا الإصدار." /></View><View style={styles.consentCard}><Text style={styles.detailTitle}>تأكيد استخدام بيانات عرض تجريبية *</Text><CheckField label="أؤكد أنني سأستخدم بيانات تجريبية فقط في هذا النموذج المحلي." value={values.clinicalDataConsent} onChange={(v) => patch('clinicalDataConsent', v)} helper="لا يوفر النموذج تخزيناً آمناً أو تشفيراً، ولا ينبغي إدخال بيانات مرضى حقيقية." /></View></View>}
        {step === 4 && <View style={styles.reviewStack}><View style={styles.reviewTitle}><Text style={styles.detailTitle}>راجع المعلومات قبل الحفظ</Text><Text style={styles.helper}>هذه مراجعة محلية للبيانات التي أدخلتها.</Text></View>{steps.slice(0, 4).map((section, index) => <View key={section} style={styles.reviewSection}><View style={styles.reviewHeader}><Text style={styles.detailTitle}>{section}</Text><Pressable onPress={() => setStep(index)}><Text style={styles.link}>تعديل</Text></Pressable></View><Text style={styles.reviewText}>{index === 0 ? `${values.displayName || '—'} · ${values.birthDate || '—'} · ${sexLabel(values.sex)}` : index === 1 ? `${values.consultReason || 'لا توجد معلومات'} · ${values.medicalHistory || 'لا يوجد تاريخ طبي'}` : index === 2 ? values.neurologicalHistory || values.knownDiagnosis || 'لا توجد معلومات موثقة' : `موافقة البيانات: ${values.clinicalDataConsent ? 'موثقة' : 'غير موثقة'} · موافقة الصوت: ${values.audioConsent ? 'موثقة' : 'غير ممنوحة'}`}</Text></View>)}<CheckField label="تأكيد مراجعة المعلومات المدخلة ودقتها" value={confirmed} onChange={setConfirmed} /></View>}
        <View style={styles.wizardActions}>{step > 0 && <ActionButton label="السابق" icon="arrow-right" variant="secondary" onPress={() => setStep((current) => current - 1)} />}<View style={styles.actionSpacer} /><ActionButton label="حفظ كمسودة" icon="content-save-outline" variant="secondary" onPress={() => save(true)} />{step < 4 ? <ActionButton label="التالي" icon="arrow-left" onPress={() => validStep() && setStep((current) => current + 1)} /> : <ActionButton label={editing ? 'حفظ التعديلات' : 'حفظ الملف'} icon="check-circle-outline" onPress={() => save(false)} />}</View>
      </Surface>
    </WorkspaceShell>
  );
}

function formFromPatient(patient: PatientRecord): PatientFormValues { const { id: _id, lastActivity: _lastActivity, active: _active, demo: _demo, ...values } = patient; return values; }

function EmptyResults({ label = 'لا توجد ملفات مطابقة لمعايير البحث.' }: { label?: string }) { return <Surface contentStyle={styles.emptyState}><MaterialCommunityIcons name="folder-search-outline" size={28} color="#7A8799" /><Text style={styles.muted}>{label}</Text></Surface>; }

const styles = StyleSheet.create({
  filters: { width: '100%', minWidth: 0, gap: 16 },
  filterPair: { width: '100%', minWidth: 0, gap: 14 },
  filterPairDesktop: { flexDirection: 'row' },
  patientCards: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tableSurface: { padding: 0, overflow: 'hidden' },
  tableHeader: { minHeight: 46, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(238,244,253,0.85)', borderBottomWidth: 1, borderColor: 'rgba(196,197,215,0.35)' },
  tableRow: { minHeight: 58, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: 'rgba(196,197,215,0.25)' },
  th: { color: '#687488', fontFamily: font.semibold, fontSize: 10, textAlign: 'right' },
  idCol: { flex: 1.1 }, nameCol: { flex: 1.6 }, dateCol: { flex: 1.2 }, statusCol: { flex: 0.8 }, actionCol: { flex: 0.7 },
  code: { color: colors.primary, fontFamily: font.mono, fontSize: 11, lineHeight: 17, writingDirection: 'ltr', textAlign: 'left' },
  name: { color: colors.ink, fontFamily: font.medium, fontSize: 12, textAlign: 'right' },
  date: { color: '#667287', fontFamily: font.mono, fontSize: 10, writingDirection: 'ltr', textAlign: 'left' },
  fileState: { color: colors.success, fontFamily: font.medium, fontSize: 11, textAlign: 'right' },
  inactive: { color: colors.draft },
  link: { color: colors.primary, fontFamily: font.semibold, fontSize: 11, textAlign: 'right' },
  patientCard: { width: '100%', minWidth: 0, gap: 11, padding: 15 },
  patientCardTablet: { width: 'auto', flexBasis: '48%', flexGrow: 1, minWidth: 260 },
  patientCardTop: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  patientName: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 15, lineHeight: 23, textAlign: 'right' },
  patientMeta: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.32)', paddingTop: 8 },
  metaText: { color: '#69768B', fontFamily: font.regular, fontSize: 11 },
  emptyState: { alignItems: 'center', gap: 10, padding: 22 },
  muted: { color: '#677388', fontFamily: font.regular, fontSize: 12, lineHeight: 19, textAlign: 'right' },
  profileActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  profileGrid: { gap: 14 },
  profileGridDesktop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  detailCard: { gap: 10, padding: 16 },
  detailSurfaceDesktop: { width: 'auto', flexBasis: '47%', flexGrow: 1, minWidth: 300 },
  detailTitle: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 14, lineHeight: 22, textAlign: 'right' },
  detailRow: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.2)', paddingVertical: 7 },
  detailLabel: { flexBasis: '34%', flexGrow: 1, flexShrink: 1, minWidth: 85, color: '#69768B', fontFamily: font.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' },
  detailValue: { flexBasis: '56%', flexGrow: 1, flexShrink: 1, minWidth: 120, color: colors.ink, fontFamily: font.medium, fontSize: 12, lineHeight: 20, textAlign: 'left' },
  longValue: { width: '100%', minWidth: 0, color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 21, textAlign: 'right' },
  caution: { color: colors.warning, fontFamily: font.regular, fontSize: 10, lineHeight: 17, textAlign: 'right' },
  historyRow: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 9, paddingHorizontal: 13, paddingVertical: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.74)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' },
  emptySurface: { alignItems: 'flex-start', gap: 10, padding: 16 },
  helper: { color: '#738098', fontFamily: font.regular, fontSize: 10, lineHeight: 16 },
  wizardSurface: { width: '100%', minWidth: 0, gap: 20, padding: 18 },
  stepper: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 9, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.3)' },
  stepItem: { maxWidth: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 },
  stepNumber: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceLow },
  stepActive: { backgroundColor: colors.primary },
  stepDone: { backgroundColor: colors.success },
  stepNumberText: { color: '#687488', fontFamily: font.semibold, fontSize: 11 },
  stepNumberTextActive: { color: colors.white },
  stepText: { color: '#69768B', fontFamily: font.medium, fontSize: 10 },
  stepTextActive: { color: colors.primary },
  formGrid: { width: '100%', minWidth: 0, gap: 16 },
  formGridDesktop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  formFieldDesktop: { width: '48%', flexGrow: 1, minWidth: 280 },
  consentStack: { gap: 13 },
  consentCard: { padding: 14, gap: 13, borderRadius: 14, backgroundColor: 'rgba(238,244,253,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' },
  reviewStack: { gap: 13 },
  reviewTitle: { gap: 4 },
  reviewSection: { gap: 8, padding: 13, borderRadius: 12, backgroundColor: 'rgba(238,244,253,0.65)' },
  reviewHeader: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  reviewText: { color: '#596579', fontFamily: font.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' },
  wizardActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 15, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.3)' },
  actionSpacer: { flex: 1 },
});
