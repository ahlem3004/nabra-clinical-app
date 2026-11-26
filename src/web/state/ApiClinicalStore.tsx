import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { api, ApiError } from '../services/api';
import type {
  AssessmentRecord,
  ClinicalStatus,
  PatientFormValues,
  PatientRecord,
  ProfessionalPreferences,
  TherapySession,
} from '../../types/clinical';
import { DemoClinicalStore, type Store } from './DemoClinicalStore';

/**
 * API-backed clinical store. Implements the same `Store` interface as the demo
 * store so the existing screens work unchanged, but reads and writes the real
 * NestJS/Prisma backend instead of in-memory state.
 *
 * Core records (patients, assessments, therapy sessions, preferences) are
 * persisted server-side. Derived clinical UI state (observations, module
 * statuses, questionnaire answers, report review/confirmation) is kept in
 * local state seeded from the assessment snapshot, because those flows are
 * mapped screen-by-screen to the backend domain/task/sign/report endpoints.
 */

type ModuleStatus = 'completed' | 'inProgress' | 'notStarted' | 'notAssessed';

interface BackendPatient {
  id: string;
  patientCode: string | null;
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  sex: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  consultReason: string | null;
  referralReason: string | null;
  medicalHistory: string | null;
  priorConditions: string | null;
  medications: string | null;
  neurologicalHistory: string | null;
  knownDiagnosis: string | null;
  knownLesionLocation: string | null;
  specialistNotes: string | null;
  status: string;
  updatedAt: string;
  consents?: { consentType: string; status: string }[];
}

interface BackendAssessment {
  id: string;
  assessmentDate: string;
  status: string;
  patientId: string;
  patient?: { id: string; patientCode: string | null };
}

interface BackendTherapy {
  id: string;
  patientId: string;
  sessionDate: string;
  durationMinutes: number | null;
  goals: string;
  exercise: string | null;
  repetitions: string | null;
  notes: string | null;
  followUpDate: string | null;
  recordingConsent: boolean;
}

function mapPatient(p: BackendPatient): PatientRecord {
  const consents = p.consents ?? [];
  return {
    id: p.patientCode ?? p.id,
    displayName: `${p.firstName} ${p.lastName}`.trim(),
    birthDate: p.dateOfBirth ?? '',
    sex:
      p.sex === 'FEMALE'
        ? 'female'
        : p.sex === 'MALE'
          ? 'male'
          : 'unspecified',
    phone: p.phone ?? '',
    email: p.email ?? '',
    address: p.address ?? '',
    consultReason: p.consultReason ?? '',
    referralReason: p.referralReason ?? '',
    medicalHistory: p.medicalHistory ?? '',
    priorConditions: p.priorConditions ?? '',
    medications: p.medications ?? '',
    neurologicalHistory: p.neurologicalHistory ?? '',
    knownDiagnosis: p.knownDiagnosis ?? '',
    knownLesionLocation: p.knownLesionLocation ?? '',
    specialistNotes: p.specialistNotes ?? '',
    audioConsent: consents.some(
      (c) => c.consentType === 'AUDIO_RECORDING' && c.status === 'GRANTED',
    ),
    clinicalDataConsent: consents.some(
      (c) => c.consentType === 'DATA_PROCESSING' && c.status === 'GRANTED',
    ),
    active: p.status === 'ACTIVE',
    lastActivity: p.updatedAt.slice(0, 10),
    demo: false,
  };
}

function mapAssessment(a: BackendAssessment): AssessmentRecord {
  const statusMap: Record<string, ClinicalStatus> = {
    DRAFT: 'draft',
    IN_PROGRESS: 'inProgress',
    COMPLETED: 'completed',
    ARCHIVED: 'draft',
  };
  return {
    id: a.id,
    patientId: a.patientId,
    date: a.assessmentDate.slice(0, 10),
    status: statusMap[a.status] ?? 'draft',
  };
}

function mapTherapy(t: BackendTherapy): TherapySession {
  return {
    id: t.id,
    patientId: t.patientId,
    date: t.sessionDate.slice(0, 10),
    durationMinutes: t.durationMinutes != null ? String(t.durationMinutes) : '',
    goals: t.goals,
    exercise: t.exercise ?? '',
    repetitions: t.repetitions ?? '',
    notes: t.notes ?? '',
    followUpDate: t.followUpDate ? t.followUpDate.slice(0, 10) : '',
    recordingConsent: t.recordingConsent,
    demo: false,
  };
}

// Renders the API-backed value into the same context the screens consume via
// `useDemoClinicalStore`, so switching providers does not require touching the
// screen code.
export function ApiClinicalStoreProvider({ children }: PropsWithChildren) {
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [observations, setObservations] = useState<Record<string, string>>({});
  const [moduleStatuses, setModuleStatuses] = useState<
    Record<string, ModuleStatus>
  >({});
  const [questionnaireAnswers, setQuestionnaireAnswers] = useState<
    Record<string, string>
  >({});
  const [professionalNotes, setProfessionalNotes] = useState<Record<string, string>>({});
  const [reportReview, setReportReview] = useState<Record<string, boolean>>({});
  const [reportConfirmed, updateReportConfirmed] = useState<Record<string, boolean>>({});
  const [severityForms, setSeverityForms] = useState<
    Record<string, Record<string, string>>
  >({});
  const [therapySessions, setTherapySessions] = useState<TherapySession[]>([]);
  const [preferences, setPreferences] = useState<ProfessionalPreferences>({
    locale: 'ar',
    appearance: 'light',
    highContrast: false,
    microphoneConsentRequired: true,
    exportBackup: false,
    notifications: true,
  });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshPatients = useCallback(async () => {
    const data = await api.get<{ items: BackendPatient[] }>('/patients');
    setPatients(data.items.map(mapPatient));
  }, []);

  const refreshAssessments = useCallback(async () => {
    const data = await api.get<{ items: BackendAssessment[] }>('/assessments');
    setAssessments(data.items.map(mapAssessment));
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await Promise.all([refreshPatients(), refreshAssessments()]);
        const stored = window.localStorage.getItem('nabra.global-preferences.v1');
        if (stored) setPreferences({ ...preferences, ...JSON.parse(stored) });
        if (active) setLoaded(true);
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Failed to load clinical data');
        setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addPatient = useCallback(
    async (values: PatientFormValues) => {
      const nameParts = values.displayName.split(/\s+/);
      const created = await api.post<BackendPatient>('/patients', {
        patientCode: null,
        firstName: nameParts[0] ?? '',
        lastName: nameParts.slice(1).join(' ') || (nameParts[0] ?? ''),
        dateOfBirth: values.birthDate || null,
        sex:
          values.sex === 'female'
            ? 'FEMALE'
            : values.sex === 'male'
              ? 'MALE'
              : 'UNSPECIFIED',
        phone: values.phone,
        email: values.email,
        address: values.address,
        consultReason: values.consultReason,
        referralReason: values.referralReason,
        medicalHistory: values.medicalHistory,
        priorConditions: values.priorConditions,
        medications: values.medications,
        neurologicalHistory: values.neurologicalHistory,
        knownDiagnosis: values.knownDiagnosis,
        knownLesionLocation: values.knownLesionLocation,
        specialistNotes: values.specialistNotes,
      });
      const record = mapPatient(created);
      setPatients((current) => [record, ...current]);
      return record;
    },
    [],
  );

  const updatePatient = useCallback(
    async (id: string, values: Partial<PatientRecord>) => {
      const current = patients.find((p) => p.id === id);
      if (!current) return;
      const nameParts = (values.displayName ?? current.displayName).split(/\s+/);
      const updated = await api.patch<BackendPatient>(`/patients/${current.id}`, {
        firstName: nameParts[0] ?? current.displayName,
        lastName: nameParts.slice(1).join(' ') || current.displayName,
        dateOfBirth: values.birthDate ?? current.birthDate,
        phone: values.phone ?? current.phone,
        email: values.email ?? current.email,
        address: values.address ?? current.address,
        consultReason: values.consultReason ?? current.consultReason,
        referralReason: values.referralReason ?? current.referralReason,
        medicalHistory: values.medicalHistory ?? current.medicalHistory,
        priorConditions: values.priorConditions ?? current.priorConditions,
        medications: values.medications ?? current.medications,
        neurologicalHistory: values.neurologicalHistory ?? current.neurologicalHistory,
        knownDiagnosis: values.knownDiagnosis ?? current.knownDiagnosis,
        knownLesionLocation: values.knownLesionLocation ?? current.knownLesionLocation,
        specialistNotes: values.specialistNotes ?? current.specialistNotes,
      });
      setPatients((list) => list.map((p) => (p.id === id ? mapPatient(updated) : p)));
    },
    [patients],
  );

  const createAssessment = useCallback(
    async (patientId: string) => {
      const created = await api.post<BackendAssessment>('/assessments', {
        patientId,
      });
      const record = mapAssessment(created);
      setAssessments((current) => [record, ...current]);
      return record;
    },
    [],
  );

  const saveAssessment = useCallback(
    async (record: AssessmentRecord) => {
      // The backend finalizes an assessment via POST /assessments/:id/complete.
      await api.post(`/assessments/${record.id}/complete`, {});
      setAssessments((current) =>
        current.map((a) => (a.id === record.id ? { ...a, status: record.status } : a)),
      );
    },
    [],
  );

  const setObservation = useCallback(
    (assessmentId: string, moduleId: string, fieldId: string, value: string) => {
      setObservations((current) => ({
        ...current,
        [`${assessmentId}:${moduleId}:${fieldId}`]: value,
      }));
    },
    [],
  );

  const setModuleStatus = useCallback(
    (assessmentId: string, moduleId: string, value: ModuleStatus) => {
      setModuleStatuses((current) => ({
        ...current,
        [`${assessmentId}:${moduleId}`]: value,
      }));
    },
    [],
  );

  const setQuestionnaireAnswer = useCallback(
    (assessmentId: string, questionId: string, value: string) => {
      setQuestionnaireAnswers((current) => ({
        ...current,
        [`${assessmentId}:${questionId}`]: value,
      }));
    },
    [],
  );

  const setProfessionalNote = useCallback(
    (assessmentId: string, value: string) => {
      setProfessionalNotes((current) => ({ ...current, [assessmentId]: value }));
    },
    [],
  );

  const setReportReviewed = useCallback(
    (assessmentId: string, value: boolean) => {
      setReportReview((current) => ({ ...current, [assessmentId]: value }));
    },
    [],
  );

  const setReportConfirmed = useCallback(
    (assessmentId: string, value: boolean) => {
      updateReportConfirmed((current) => ({ ...current, [assessmentId]: value }));
    },
    [],
  );

  const setSeverityValue = useCallback(
    (assessmentId: string, key: string, value: string) => {
      setSeverityForms((current) => ({
        ...current,
        [assessmentId]: { ...current[assessmentId], [key]: value },
      }));
    },
    [],
  );

  const addTherapySession = useCallback(
    async (session: Omit<TherapySession, 'id' | 'demo'>) => {
      const created = await api.post<BackendTherapy>(
        `/patients/${session.patientId}/therapy-sessions`,
        {
          sessionDate: session.date,
          durationMinutes: session.durationMinutes ? Number(session.durationMinutes) : null,
          goals: session.goals,
          exercise: session.exercise,
          repetitions: session.repetitions,
          notes: session.notes,
          followUpDate: session.followUpDate,
          recordingConsent: session.recordingConsent,
        },
      );
      setTherapySessions((current) => [mapTherapy(created), ...current]);
    },
    [],
  );

  const setPreference = useCallback(
    async <K extends keyof ProfessionalPreferences>(
      key: K,
      value: ProfessionalPreferences[K],
    ) => {
      const next = { ...preferences, [key]: value } as ProfessionalPreferences;
      setPreferences(next);
      window.localStorage.setItem('nabra.global-preferences.v1', JSON.stringify(next));
      try {
        await api.patch('/users/me/preferences', { preferences: next });
      } catch {
        // Preferences are also cached locally; a failed sync is non-fatal.
      }
    },
    [preferences],
  );

  const value = useMemo<Store>(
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
      addTherapySession,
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
      addTherapySession,
      setPreference,
    ],
  );

  return <DemoClinicalStore.Provider value={value}>{children}</DemoClinicalStore.Provider>;
}

export type { Store } from './DemoClinicalStore';
