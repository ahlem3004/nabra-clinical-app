import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import type { AssessmentRecord, PatientFormValues, PatientRecord, ProfessionalPreferences, TherapySession } from '../../types/clinical';
import {
  findingsObservationKey,
  findingsSignKey,
  newObservationLocalId,
  type ObservationEntry,
  type SignEntry,
  type SignStatusValue,
} from './clinicalMappings';

const initialPatients: PatientRecord[] = [
  { id: 'PAT-001', code: 'PAT-001', displayName: 'سارة م. (تجريبي)', birthDate: '1987-04-12', sex: 'female', phone: '', email: '', address: '', consultReason: 'سبب استشارة تجريبي.', referralReason: 'إحالة تجريبية للتقييم السريري.', medicalHistory: 'لا توجد معلومات موثقة في سجل العرض.', priorConditions: '', medications: '', neurologicalHistory: 'غير متوفر في بيانات العرض.', knownDiagnosis: '', knownLesionLocation: '', specialistNotes: '', audioConsent: false, clinicalDataConsent: true, active: true, lastActivity: '2026-11-20', demo: true },
  { id: 'PAT-002', code: 'PAT-002', displayName: 'كريم ب. (تجريبي)', birthDate: '1979-09-02', sex: 'male', phone: '', email: '', address: '', consultReason: 'سبب استشارة تجريبي.', referralReason: 'إحالة تجريبية موثقة للعرض.', medicalHistory: '', priorConditions: '', medications: '', neurologicalHistory: '', knownDiagnosis: '', knownLesionLocation: '', specialistNotes: '', audioConsent: false, clinicalDataConsent: true, active: true, lastActivity: '2026-11-19', demo: true },
  { id: 'PAT-003', code: 'PAT-003', displayName: 'نادية ح. (تجريبي)', birthDate: '1991-02-24', sex: 'female', phone: '', email: '', address: '', consultReason: 'سبب استشارة تجريبي.', referralReason: 'إحالة تجريبية موثقة للعرض.', medicalHistory: '', priorConditions: '', medications: '', neurologicalHistory: '', knownDiagnosis: '', knownLesionLocation: '', specialistNotes: '', audioConsent: false, clinicalDataConsent: true, active: true, lastActivity: '2026-11-18', demo: true },
  { id: 'PAT-004', code: 'PAT-004', displayName: 'يوسف ع. (تجريبي)', birthDate: '1968-07-10', sex: 'male', phone: '', email: '', address: '', consultReason: 'سبب استشارة تجريبي.', referralReason: 'إحالة تجريبية موثقة للعرض.', medicalHistory: '', priorConditions: '', medications: '', neurologicalHistory: '', knownDiagnosis: '', knownLesionLocation: '', specialistNotes: '', audioConsent: false, clinicalDataConsent: true, active: false, lastActivity: '2026-11-15', demo: true },
];

const initialAssessments: AssessmentRecord[] = [
  { id: 'ASM-2026-104', patientId: 'PAT-001', date: '2026-11-20', status: 'completed' },
  { id: 'ASM-2026-103', patientId: 'PAT-002', date: '2026-11-19', status: 'inProgress' },
  { id: 'ASM-2026-102', patientId: 'PAT-003', date: '2026-11-18', status: 'completed' },
  { id: 'ASM-2026-101', patientId: 'PAT-004', date: '2026-11-15', status: 'draft' },
];

export interface Store {
  patients: PatientRecord[];
  assessments: AssessmentRecord[];
  observations: Record<string, string>;
  moduleStatuses: Record<string, 'completed' | 'inProgress' | 'notStarted' | 'notAssessed'>;
  questionnaireAnswers: Record<string, string>;
  professionalNotes: Record<string, string>;
  reportReview: Record<string, boolean>;
  reportConfirmed: Record<string, boolean>;
  severityForms: Record<string, Record<string, string>>;
  /** Phase 3 (API mode only): per-form-group persistence status. Demo mode
   *  always provides {} — persistence badges render nothing. */
  persistState: Record<string, import('./clinicalMappings').PersistStatus>;
  /** G2 structured clinical findings (design: docs/g2-findings-persistence-design.md).
   *  Signs are keyed per (assessment, domainCode, signCode) pair — changes
   *  upsert the SAME row. Observations are an append-only log. */
  findingsSigns: Record<string, SignEntry>;
  findingsObservations: Record<string, ObservationEntry>;
  therapySessions: TherapySession[];
  preferences: ProfessionalPreferences;
  addPatient: (values: PatientFormValues) => PatientRecord | Promise<PatientRecord>;
  updatePatient: (id: string, values: Partial<PatientRecord>) => void;
  saveAssessment: (record: AssessmentRecord) => void;
  createAssessment: (patientId: string) => AssessmentRecord | Promise<AssessmentRecord>;
  setObservation: (assessmentId: string, moduleId: string, fieldId: string, value: string) => void;
  setModuleStatus: (assessmentId: string, moduleId: string, value: 'completed' | 'inProgress' | 'notStarted' | 'notAssessed') => void;
  setQuestionnaireAnswer: (assessmentId: string, questionId: string, value: string) => void;
  setProfessionalNote: (assessmentId: string, value: string) => void;
  setReportReviewed: (assessmentId: string, value: boolean) => void;
  setReportConfirmed: (assessmentId: string, value: boolean) => void;
  setSeverityValue: (assessmentId: string, key: string, value: string) => void;
  setFindingsSign: (assessmentId: string, domainCode: string, signCode: string, entry: { status: SignStatusValue; notes: string }) => void;
  addFindingsObservation: (assessmentId: string, domainCode: string, observation: string) => void;
  addTherapySession: (session: Omit<TherapySession, 'id' | 'demo'>) => void;
  /** API mode: GET /patients/:id/therapy-sessions for the chosen patient
   *  (backend has no cross-patient list — loaded per selection, merged by id).
   *  Demo mode: no-op (fixtures already local). */
  loadTherapySessionsForPatient: (patientId: string) => void | Promise<void>;
  setPreference: <K extends keyof ProfessionalPreferences>(key: K, value: ProfessionalPreferences[K]) => Promise<void>;
}

export const DemoClinicalStore = createContext<Store | null>(null);
const PREFERENCES_STORAGE_KEY = 'nabra.global-preferences.v1';
const defaultPreferences: ProfessionalPreferences = {
  locale: 'ar',
  appearance: 'light',
  highContrast: false,
  microphoneConsentRequired: true,
  exportBackup: false,
  notifications: true,
};

function loadInitialPreferences(): ProfessionalPreferences {
  try {
    const stored = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<ProfessionalPreferences>;
      return {
        ...defaultPreferences,
        ...parsed,
        locale: parsed.locale === 'fr' || parsed.locale === 'en' ? parsed.locale : 'ar',
        appearance: parsed.appearance === 'dark' ? 'dark' : 'light',
      };
    }
  } catch {
    // Ignore storage errors
  }
  return defaultPreferences;
}

export function DemoClinicalStoreProvider({ children }: PropsWithChildren) {
  const [patients, setPatients] = useState(initialPatients);
  const [assessments, setAssessments] = useState(initialAssessments);
  const [observations, setObservations] = useState<Record<string, string>>({});
  const [findingsSigns, setFindingsSigns] = useState<Record<string, SignEntry>>({});
  const [findingsObservations, setFindingsObservations] = useState<Record<string, ObservationEntry>>({});
  const [moduleStatuses, setModuleStatuses] = useState<Record<string, 'completed' | 'inProgress' | 'notStarted' | 'notAssessed'>>({});
  const [questionnaireAnswers, setQuestionnaireAnswers] = useState<Record<string, string>>({});
  const [professionalNotes, setProfessionalNotes] = useState<Record<string, string>>({});
  const [reportReview, setReportReview] = useState<Record<string, boolean>>({});
  const [reportConfirmed, updateReportConfirmed] = useState<Record<string, boolean>>({});
  const [severityForms, setSeverityForms] = useState<Record<string, Record<string, string>>>({});
  const [therapySessions, setTherapySessions] = useState<TherapySession[]>([]);
  const [preferences, setPreferences] = useState<ProfessionalPreferences>(loadInitialPreferences);
  const preferencesRef = useRef(preferences);

  useEffect(() => {
    const dir = preferences.locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dir = dir;
    document.documentElement.lang = preferences.locale;
    document.documentElement.setAttribute('data-locale', preferences.locale);
    document.documentElement.setAttribute('data-theme', preferences.appearance);
    document.documentElement.setAttribute('data-contrast', preferences.highContrast ? 'high' : 'normal');
  }, [preferences.locale, preferences.appearance, preferences.highContrast]);

  const addPatient = useCallback((values: PatientFormValues) => {
    const nextNumber = patients.reduce((max, patient) => Math.max(max, Number(patient.id.replace(/\D/g, '')) || 0), 0) + 1;
    const patient: PatientRecord = { ...values, id: `PAT-${String(nextNumber).padStart(3, '0')}`, code: `PAT-${String(nextNumber).padStart(3, '0')}`, lastActivity: new Date().toISOString().slice(0, 10), active: true, demo: true };
    setPatients((current) => [patient, ...current]);
    return patient;
  }, [patients]);

  const updatePatient = useCallback((id: string, values: Partial<PatientRecord>) => {
    setPatients((current) => current.map((patient) => (patient.id === id ? { ...patient, ...values } : patient)));
  }, []);

  const saveAssessment = useCallback((record: AssessmentRecord) => {
    setAssessments((current) => [record, ...current.filter((item) => item.id !== record.id)]);
  }, []);

  const createAssessment = useCallback((patientId: string) => {
    const today = new Date().toISOString().slice(0, 10);
    const serial = assessments.reduce((max, item) => Math.max(max, Number(item.id.split('-').slice(-1)[0]) || 0), 100) + 1;
    const record: AssessmentRecord = { id: `ASM-${today.slice(0, 4)}-${serial}`, patientId, date: today, status: 'draft' };
    setAssessments((current) => [record, ...current]);
    return record;
  }, [assessments]);

  const setObservation = useCallback((assessmentId: string, moduleId: string, fieldId: string, value: string) => {
    const key = `${assessmentId}:${moduleId}:${fieldId}`;
    setObservations((current) => ({ ...current, [key]: value }));
  }, []);

  // G2 structured findings — demo mode keeps everything in-memory (no
  // network, no persistence claims); the API provider wires the SAME
  // interface to the existing findings endpoints with honest persist states.
  const setFindingsSign = useCallback((assessmentId: string, domainCode: string, signCode: string, entry: { status: SignStatusValue; notes: string }) => {
    const key = findingsSignKey(assessmentId, domainCode, signCode);
    setFindingsSigns((current) => ({ ...current, [key]: { status: entry.status, notes: entry.notes } }));
  }, []);

  const addFindingsObservation = useCallback((assessmentId: string, domainCode: string, observation: string) => {
    const key = findingsObservationKey(assessmentId, newObservationLocalId());
    setFindingsObservations((current) => ({ ...current, [key]: { id: null, domainCode, observation, observedAt: null } }));
  }, []);

  const setModuleStatus = useCallback((assessmentId: string, moduleId: string, value: 'completed' | 'inProgress' | 'notStarted' | 'notAssessed') => {
    setModuleStatuses((current) => ({ ...current, [`${assessmentId}:${moduleId}`]: value }));
  }, []);

  const setQuestionnaireAnswer = useCallback((assessmentId: string, questionId: string, value: string) => {
    setQuestionnaireAnswers((current) => ({ ...current, [`${assessmentId}:${questionId}`]: value }));
  }, []);

  const setProfessionalNote = useCallback((assessmentId: string, value: string) => {
    setProfessionalNotes((current) => ({ ...current, [assessmentId]: value }));
  }, []);

  const setReportReviewed = useCallback((assessmentId: string, value: boolean) => {
    setReportReview((current) => ({ ...current, [assessmentId]: value }));
  }, []);

  const setReportConfirmed = useCallback((assessmentId: string, value: boolean) => {
    updateReportConfirmed((current) => ({ ...current, [assessmentId]: value }));
  }, []);

  const setSeverityValue = useCallback((assessmentId: string, key: string, value: string) => {
    setSeverityForms((current) => ({ ...current, [assessmentId]: { ...current[assessmentId], [key]: value } }));
  }, []);

  // Demo mode: session history is local fixtures; nothing to load.
  const loadTherapySessionsForPatient = useCallback((_patientId: string) => {}, []);

  const addTherapySession = useCallback((session: Omit<TherapySession, 'id' | 'demo'>) => {
    setTherapySessions((current) => [{ ...session, id: `TH-${String(current.length + 1).padStart(3, '0')}`, demo: true }, ...current]);
  }, []);

  const setPreference = useCallback(async <K extends keyof ProfessionalPreferences>(key: K, value: ProfessionalPreferences[K]) => {
    const next = { ...preferencesRef.current, [key]: value } as ProfessionalPreferences;
    preferencesRef.current = next;
    setPreferences(next);
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  }, []);

  const value = useMemo(
    () => ({
      patients,
      assessments,
      observations,
      moduleStatuses,
      questionnaireAnswers,
      professionalNotes,
      reportReview,
      reportConfirmed,
      severityForms,
      persistState: {},
      findingsSigns,
      findingsObservations,
      therapySessions,
      preferences,
      addPatient,
      updatePatient,
      saveAssessment,
      createAssessment,
      setObservation,
      setModuleStatus,
      setQuestionnaireAnswer,
      setProfessionalNote,
      setReportReviewed,
      setReportConfirmed,
      setSeverityValue,
      setFindingsSign,
      addFindingsObservation,
      addTherapySession,
      loadTherapySessionsForPatient,
      setPreference,
    }),
    [
      patients,
      assessments,
      observations,
      moduleStatuses,
      questionnaireAnswers,
      professionalNotes,
      reportReview,
      reportConfirmed,
      severityForms,
      therapySessions,
      preferences,
      addPatient,
      updatePatient,
      saveAssessment,
      createAssessment,
      setObservation,
      setModuleStatus,
      setQuestionnaireAnswer,
      setProfessionalNote,
      setReportReviewed,
      setReportConfirmed,
      setSeverityValue,
      findingsSigns,
      findingsObservations,
      setFindingsSign,
      addFindingsObservation,
      addTherapySession,
      loadTherapySessionsForPatient,
      setPreference,
    ],
  );

  return <DemoClinicalStore.Provider value={value}>{children}</DemoClinicalStore.Provider>;
}

export function useDemoClinicalStore() {
  const ctx = useContext(DemoClinicalStore);
  if (!ctx) throw new Error('useDemoClinicalStore must be used within DemoClinicalStoreProvider');
  return ctx;
}
