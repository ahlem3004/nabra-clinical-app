import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { api, ApiError } from '../services/api';
import { authApi } from '../services/authApi';
import type {
  AssessmentRecord,
  ClinicalStatus,
  ConsentRecord,
  ConsentType,
  PatientFormValues,
  PatientRecord,
  ProfessionalPreferences,
  TherapySession,
} from '../../types/clinical';
import { DemoClinicalStore, type Store } from './DemoClinicalStore';
import { useAuthOptional } from './AuthStore';
import type { PersistStatus } from './clinicalMappings';


/** Minimal GET /signs row shape (mapped by clinicalMappings helpers). */
interface SignRowLike {
  id: string;
  domainCode: string;
  signCode: string;
  status: string;
  notes: string | null;
}

/** Minimal GET /observations row shape. */
interface ObservationRowLike {
  id: string;
  domainCode: string;
  observation: string;
  observedAt: string | null;
}

import {
  ClinicalPersistenceController,
  type ClinicalPersistenceApi,
  type ClinicalPersistencePorts,
  type ResponseRowLike,
} from './clinicalPersistence';
import {
  findingsObservationKey,
  findingsSignKey,
  newObservationLocalId,
  validateObservationEntry,
  validateSignEntry,
  type ObservationEntry,
  type SignEntry,
  type SignStatusValue,
} from './clinicalMappings';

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
  knownCause: string | null;
  specialistNotes: string | null;
  consultReasonOptions: string[] | null;
  medicalConditions: string[] | null;
  symptomOnsetDate: string | null;
  medicalEvaluation: string | null;
  medicalExams: string | null;
  imagingModalities: string[] | null;
  imagingReport: string | null;
  status: string;
  updatedAt: string;
  consents?: { consentType: string; status: string }[];
}

/** Full consent row as returned by GET /patients/:id/consents. */
interface BackendConsent {
  id: string;
  consentType: 'DATA_PROCESSING' | 'AUDIO_RECORDING';
  status: 'GRANTED' | 'WITHDRAWN';
  grantedAt: string;
  withdrawnAt: string | null;
  expiresAt: string | null;
}

interface BackendAssessment {
  id: string;
  assessmentDate: string;
  status: string;
  patientId: string;
  patient?: { id: string; patientCode: string | null };
  _count?: { reports: number; domains: number };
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
    // C1 fix: the store id MUST be the backend UUID — the display patientCode
    // is NOT accepted by the mutation endpoints (they match the UUID), so
    // keying records by code made every patient update a guaranteed 404.
    id: p.id,
    code: p.patientCode ?? '',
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
    knownCause: p.knownCause ?? '',
    specialistNotes: p.specialistNotes ?? '',
    consultReasonOptions: Array.isArray(p.consultReasonOptions) ? p.consultReasonOptions : [],
    medicalConditions: Array.isArray(p.medicalConditions) ? p.medicalConditions : [],
    symptomOnsetDate: p.symptomOnsetDate ? p.symptomOnsetDate.slice(0, 10) : '',
    medicalEvaluation: p.medicalEvaluation ?? '',
    medicalExams: p.medicalExams ?? '',
    imagingModalities: Array.isArray(p.imagingModalities) ? p.imagingModalities : [],
    imagingReport: p.imagingReport ?? '',
    // Resolved at creation from the auth session (see addPatient); the list
    // endpoint payload carries no clinician identity, so edits keep it blank-safe.
    clinicianName: '',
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
    reportCount: a._count?.reports ?? 0,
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
  // G2 structured clinical findings (existing endpoints only; design:
  // docs/g2-findings-persistence-design.md). Signs upsert per (assessment,
  // domainCode, signCode) pair; observations are an append-only log.
  const [findingsSigns, setFindingsSigns] = useState<Record<string, SignEntry>>({});
  const [findingsObservations, setFindingsObservations] = useState<Record<string, ObservationEntry>>({});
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
  const auth = useAuthOptional();
  const authStatus = auth?.status ?? 'anonymous';
  const clinicContextValid = auth?.clinicContextValid ?? null;
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Phase 3: explicit persistence tracking, keyed per form group
   *  (severity:<id>, comparison:<id>, questionnaire:<id>:<qid>). Empty in
   *  demo mode — persistence badges render only in API mode. */
  const [persistState, setPersistState] = useState<Record<string, PersistStatus>>({});
  // Phase 3 validation round: persistence scheduling/state/payload logic moved
  // into ClinicalPersistenceController (unit-tested with fake timers in
  // clinicalPersistence.spec.ts). The provider keeps only the React-specific
  // pieces: persistState rendering state, the latest-form flush mechanism
  // (read-only state updater), the seeding sinks, and unmount cleanup.
  const activeRef = useRef(true);
  // Blank-page/hoisting fix: the provider now mounts above the auth gate, so
  // loading must be tied to the REAL session — never fetch while anonymous,
  // and never keep one account's clinical records after logout (they must not
  // leak into a following login of a different user/clinic).
  const persistenceRef = useRef<ClinicalPersistenceController | null>(null);
  if (!persistenceRef.current) {
    const persistenceApi: ClinicalPersistenceApi = {
      putSeverity: (assessmentId, payload) =>
        api.put(`/assessments/${assessmentId}/severity`, payload),
      putComparison: (assessmentId, payload) =>
        api.put(`/assessments/${assessmentId}/comparison`, payload),
      putQuestionnaireResponse: (assessmentId, questionId, answerValue, responseState) =>
        api.put(
          `/assessments/${assessmentId}/questionnaire/responses`,
          answerValue === undefined
            ? { questionId, responseState }
            : { questionId, answerValue, responseState },
        ),
      getSeverity: (assessmentId) =>
        api.get<Record<string, unknown> | null>(`/assessments/${assessmentId}/severity`),
      getComparison: (assessmentId) =>
        api.get<{
          selectedProfile: string | null;
          evidence: Record<string, Record<string, string>> | null;
          clinicianNotes: string | null;
          confirmed: boolean;
        }>(`/assessments/${assessmentId}/comparison`),
      getResponses: (assessmentId) =>
        api.get<{ items?: ResponseRowLike[] } | ResponseRowLike[]>(
          `/assessments/${assessmentId}/questionnaire/responses`,
        ),
      // ---- G2 structured findings (existing backend endpoints) ----
      getSigns: (assessmentId) => api.get<SignRowLike[]>(`/assessments/${assessmentId}/signs`),
      getObservations: (assessmentId) =>
        api.get<ObservationRowLike[]>(`/assessments/${assessmentId}/observations`),
      postSign: (assessmentId, payload) =>
        api.post<{ id: string }>(`/assessments/${assessmentId}/signs`, payload),
      patchSign: (assessmentId, signId, payload) =>
        api.patch<unknown>(`/assessments/${assessmentId}/signs/${signId}`, payload),
      postObservation: (assessmentId, payload) =>
        api.post<{ id: string; observedAt?: string | null }>(
          `/assessments/${assessmentId}/observations`,
          payload,
        ),
    };
    // Flush entries run inside READ-ONLY state updaters (same map reference
    // returned) so the payload is always rebuilt from the LATEST committed
    // form — the pre-existing Phase 3 mechanism, kept unchanged. They reach
    // the controller through persistenceRef, which is assigned right below.
    const persistencePorts: ClinicalPersistencePorts = {
      setPersistState: (key, status) =>
        setPersistState((current) => ({ ...current, [key]: status })),
      flushSeverityForm: (assessmentId) => {
        setSeverityForms((latestMap) => {
          persistenceRef.current?.flushSeverity(assessmentId, latestMap[assessmentId] ?? {});
          return latestMap; // no state change; read-only flush
        });
      },
      flushComparisonForm: (assessmentId) => {
        setSeverityForms((latestMap) => {
          persistenceRef.current?.flushComparison(assessmentId, latestMap[assessmentId] ?? {});
          return latestMap; // no state change; read-only flush
        });
      },
      onSeedForm: (assessmentId, form) => {
        if (!activeRef.current) return;
        setSeverityForms((current) => ({ ...current, [assessmentId]: form }));
      },
      onSeedAnswers: (assessmentId, answers) => {
        if (!activeRef.current) return;
        setQuestionnaireAnswers((current) => {
          const next = { ...current };
          for (const [qid, value] of Object.entries(answers)) {
            next[`${assessmentId}:${qid}`] = value;
          }
          return next;
        });
      },
      // ---- G2 structured findings ports ----
      flushFindingsSignsForm: (assessmentId) => {
        setFindingsSigns((latestMap) => {
          persistenceRef.current?.flushFindingsSigns(assessmentId, latestMap);
          return latestMap; // no state change; read-only flush
        });
      },
      flushFindingsObservationsForm: (assessmentId) => {
        setFindingsObservations((latestMap) => {
          persistenceRef.current?.flushFindingsObservations(assessmentId, latestMap);
          return latestMap; // no state change; read-only flush
        });
      },
      onSeedSigns: (assessmentId, entries) => {
        if (!activeRef.current) return;
        setFindingsSigns((current) => ({ ...current, ...entries }));
      },
      onSeedObservations: (assessmentId, entries) => {
        if (!activeRef.current) return;
        setFindingsObservations((current) => ({ ...current, ...entries }));
      },
      onObservationPersisted: (assessmentId, key, serverId, observedAt) => {
        if (!activeRef.current) return;
        setFindingsObservations((current) => {
          const entry = current[key];
          if (!entry || entry.id) return current; // already confirmed; no change
          return {
            ...current,
            [key]: { ...entry, id: serverId, observedAt: observedAt ?? entry.observedAt },
          };
        });
      },
    };
    persistenceRef.current = new ClinicalPersistenceController(persistenceApi, persistencePorts);
  }

  const refreshPatients = useCallback(async () => {
    const data = await api.get<{ items: BackendPatient[] }>('/patients');
    setPatients(data.items.map(mapPatient));
  }, []);

  const refreshAssessments = useCallback(async () => {
    const data = await api.get<{ items: BackendAssessment[] }>('/assessments');
    setAssessments(data.items.map(mapAssessment));
  }, []);

  useEffect(() => {
    // Auth-aware loading. Pre-auth (loading/anonymous) or no usable clinic
    // context: NO clinical fetches fire (the session cookie would 401), the
    // clinical state is cleared so records from a previous login can never
    // leak into another one, and `loaded` is set so screens render honest
    // empty states instead of hanging on a spinner.
    if (authStatus !== 'authenticated' || clinicContextValid === false) {
      setPatients([]);
      setAssessments([]);
      setObservations({});
      setFindingsSigns({});
      setFindingsObservations({});
      setModuleStatuses({});
      setQuestionnaireAnswers({});
      setProfessionalNotes({});
      setReportReview({});
      updateReportConfirmed({});
      setSeverityForms({});
      setTherapySessions([]);
      setPersistState({});
      setLoadError(null);
      setLoaded(true);
      persistenceRef.current?.dispose();
      persistenceRef.current = null;
      return;
    }
    let active = true;
    activeRef.current = true;
    (async () => {
      try {
        const [me] = await Promise.all([
          authApi.me().catch(() => null),
          refreshPatients(),
          refreshAssessments(),
        ]);
        if (!active) return;
        let resolvedPrefs: Partial<ProfessionalPreferences> = {};
        try {
          const stored = window.localStorage.getItem('nabra.global-preferences.v1');
          if (stored) resolvedPrefs = JSON.parse(stored) as Partial<ProfessionalPreferences>;
        } catch {
          // Ignore malformed local preference JSON
        }
        if (me?.preference) {
          resolvedPrefs = {
            ...resolvedPrefs,
            locale:
              me.preference.locale === 'fr' || me.preference.locale === 'en'
                ? me.preference.locale
                : me.preference.locale === 'ar'
                  ? 'ar'
                  : resolvedPrefs.locale,
            appearance:
              me.preference.appearance === 'dark' || me.preference.appearance === 'light'
                ? me.preference.appearance
                : resolvedPrefs.appearance,
            ...(typeof me.preference.highContrast === 'boolean'
              ? { highContrast: me.preference.highContrast }
              : {}),
            ...(typeof me.preference.microphoneConsentRequired === 'boolean'
              ? { microphoneConsentRequired: me.preference.microphoneConsentRequired }
              : {}),
            ...(typeof me.preference.exportBackup === 'boolean'
              ? { exportBackup: me.preference.exportBackup }
              : {}),
            ...(typeof me.preference.notifications === 'boolean'
              ? { notifications: me.preference.notifications }
              : {}),
          };
        }
        setPreferences((current) => {
          const next = { ...current, ...resolvedPrefs };
          try {
            window.localStorage.setItem('nabra.global-preferences.v1', JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
        if (active) setLoaded(true);
        // Phase 3 reload seeding: pull persisted severity/comparison forms and
        // questionnaire responses for the clinic's assessments so nothing the
        // clinician saved disappears after a refresh. Failures here are
        // surfaced as 'error' persistence state, never faked as saved.
        const list = await api.get<{ items: BackendAssessment[] }>('/assessments');
        await Promise.all(
          list.items.map(async (item) => {
            try {
              await persistenceRef.current?.seedAssessment(item.id);
            } catch {
              if (activeRef.current) {
                setPersistState((current) => ({
                  ...current,
                  [`seed:${item.id}`]: 'error',
                }));
              }
            }
          }),
        );
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Failed to load clinical data');
        setLoaded(true);
      }
    })();
    return () => {
      active = false;
      activeRef.current = false;
      persistenceRef.current?.dispose();
      // Recreate on the next effect run (re-login / clinic switch): the
      // disposed controller must never be reused.
      persistenceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus, clinicContextValid]);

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
        knownCause: values.knownCause,
        specialistNotes: values.specialistNotes,
        consultReasonOptions: values.consultReasonOptions,
        medicalConditions: values.medicalConditions,
        symptomOnsetDate: values.symptomOnsetDate || null,
        medicalEvaluation: values.medicalEvaluation,
        medicalExams: values.medicalExams,
        imagingModalities: values.imagingModalities,
        imagingReport: values.imagingReport,
      });
      const record = { ...mapPatient(created) };
      // Orthophoniste association: the creating user IS the authenticated
      // session user (the backend assigns the file to the creator's
      // membership). Kept on the local record for display; the backend
      // remains the source of truth via the assignment rows.
      const sessionUser = auth?.session;
      if (sessionUser) {
        record.clinicianName = `${sessionUser.firstName} ${sessionUser.lastName}`.trim();
      }
      setPatients((current) => [record, ...current]);
      return record;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auth],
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
        knownCause: values.knownCause ?? current.knownCause,
        specialistNotes: values.specialistNotes ?? current.specialistNotes,
        consultReasonOptions: values.consultReasonOptions ?? current.consultReasonOptions,
        medicalConditions: values.medicalConditions ?? current.medicalConditions,
        symptomOnsetDate: values.symptomOnsetDate ?? current.symptomOnsetDate,
        medicalEvaluation: values.medicalEvaluation ?? current.medicalEvaluation,
        medicalExams: values.medicalExams ?? current.medicalExams,
        imagingModalities: values.imagingModalities ?? current.imagingModalities,
        imagingReport: values.imagingReport ?? current.imagingReport,
        // Archive/restore integration: the backend PATCH accepts
        // status ACTIVE|ARCHIVED (UpdatePatientDto) — mapped from the
        // frontend's `active` flag. Omitted when unchanged.
        ...(values.active === undefined ? {} : { status: values.active ? 'ACTIVE' : 'ARCHIVED' }),
      });
      setPatients((list) => list.map((p) => (p.id === id ? mapPatient(updated) : p)));
    },
    [patients],
  );

  // ---- Consents (API mode): real persisted records from
  // GET/POST /patients/:id/consents (+ /:consentId/withdraw). After every
  // mutation the consents list AND the patient's derived flags
  // (audioConsent / clinicalDataConsent) are refreshed so the UI reflects
  // the server state immediately. No optimistic-only display: the flags are
  // recomputed from the reloaded server records.
  const [consentsByPatient, setConsentsByPatient] = useState<Record<string, ConsentRecord[]>>({});

  const mapConsent = (c: BackendConsent): ConsentRecord => ({
    id: c.id,
    consentType: c.consentType,
    status: c.status,
    grantedAt: c.grantedAt,
    withdrawnAt: c.withdrawnAt,
    expiresAt: c.expiresAt,
    demo: false,
  });

  const applyConsentsToPatient = useCallback(
    (patientId: string, records: ConsentRecord[]) => {
      setPatients((list) =>
        list.map((p) =>
          p.id === patientId
            ? {
                ...p,
                audioConsent: records.some(
                  (c) => c.consentType === 'AUDIO_RECORDING' && c.status === 'GRANTED' && (!c.expiresAt || new Date(c.expiresAt).getTime() > Date.now()),
                ),
                clinicalDataConsent: records.some(
                  (c) => c.consentType === 'DATA_PROCESSING' && c.status === 'GRANTED' && (!c.expiresAt || new Date(c.expiresAt).getTime() > Date.now()),
                ),
              }
            : p,
        ),
      );
    },
    [],
  );

  const loadConsentsForPatient = useCallback(async (patientId: string) => {
    const rows = await api.get<BackendConsent[]>(`/patients/${patientId}/consents`);
    const records = rows.map(mapConsent);
    setConsentsByPatient((current) => ({ ...current, [patientId]: records }));
    applyConsentsToPatient(patientId, records);
  }, [applyConsentsToPatient]);

  const grantPatientConsent = useCallback(
    async (patientId: string, consentType: ConsentType, expiresAt?: string | null) => {
      // The backend re-validates clinic isolation + duplicate-active and
      // writes the CONSENT_GRANT audit event; failures surface to the caller.
      await api.post(`/patients/${patientId}/consents`, {
        consentType,
        ...(expiresAt ? { expiresAt } : {}),
      });
      await loadConsentsForPatient(patientId);
    },
    [loadConsentsForPatient],
  );

  const withdrawPatientConsent = useCallback(
    async (patientId: string, consentId: string) => {
      await api.post(`/patients/${patientId}/consents/${consentId}/withdraw`, {});
      await loadConsentsForPatient(patientId);
    },
    [loadConsentsForPatient],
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
      // Immediate persistence through the controller: non-empty values PUT
      // with their ResponseState; an emptied value PUTs a persisted clear
      // (responseState NOT_EVALUATED, answerValue omitted — R16 resolution:
      // previously local-only, which let the old answer resurrect on reload).
      persistenceRef.current?.persistQuestionnaireAnswer(assessmentId, questionId, value);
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
      // Classification + debounced scheduling live in the persistence
      // controller: comparison keys → PUT /comparison (G4), mapped severity
      // keys → PUT /severity (G3), local-only keys ('notes') → no persistence.
      persistenceRef.current?.persistSeverityValue(assessmentId, key);
    },
    [],
  );

  // G2 structured findings. Validation runs BEFORE any state/persistence
  // (honest: invalid input never enters the store nor reaches the network);
  // the persistence controller owns debouncing, upsert refs, and states.
  const setFindingsSign = useCallback(
    (assessmentId: string, domainCode: string, signCode: string, entry: { status: SignStatusValue; notes: string }) => {
      if (validateSignEntry(domainCode, signCode, entry.status, entry.notes)) return;
      const key = findingsSignKey(assessmentId, domainCode, signCode);
      setFindingsSigns((current) => ({
        ...current,
        [key]: { status: entry.status, notes: entry.notes },
      }));
      persistenceRef.current?.persistFindingsSign(assessmentId, key);
    },
    [],
  );

  const addFindingsObservation = useCallback(
    (assessmentId: string, domainCode: string, observation: string) => {
      if (validateObservationEntry(domainCode, observation)) return;
      const key = findingsObservationKey(assessmentId, newObservationLocalId());
      setFindingsObservations((current) => ({
        ...current,
        [key]: { id: null, domainCode, observation, observedAt: null },
      }));
      persistenceRef.current?.persistFindingsObservation(assessmentId, key);
    },
    [],
  );

  // Therapy history integration: the backend exposes GET/POST per patient
  // (no cross-patient list), so sessions are loaded for a chosen patient and
  // merged by id. Until a patient is selected the list is honestly empty —
  // never seeded with demo data (static-data elimination mission).
  const loadTherapySessionsForPatient = useCallback(async (patientId: string) => {
    if (!patientId) return;
    const rows = await api.get<BackendTherapy[]>(`/patients/${patientId}/therapy-sessions`);
    const loaded = rows.map(mapTherapy);
    setTherapySessions((current) => {
      const seen = new Set(current.map((session) => session.id));
      return [...loaded.filter((session) => !seen.has(session.id)), ...current];
    });
  }, []);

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
        await api.patch('/users/me/preferences', {
          locale: next.locale,
          appearance: next.appearance,
          highContrast: next.highContrast,
          microphoneConsentRequired: next.microphoneConsentRequired,
          exportBackup: next.exportBackup,
          notifications: next.notifications,
        });
      } catch {
        // Preferences are also cached locally; a failed sync is non-fatal.
      }
    },
    [preferences],
  );

  // Truthful list-loading state for the landing screens (assessments/audio).
  // 'error' only reflects the INITIAL load failure; refreshes surface their
  // own notices on the screens that triggered them.
  const dataLoadState: 'loading' | 'ready' | 'error' = loadError && loaded ? 'error' : loaded ? 'ready' : 'loading';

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
      persistState,
      therapySessions,
      preferences,
      findingsSigns,
      findingsObservations,
      addPatient,
      updatePatient,
      consentsByPatient,
      loadConsentsForPatient,
      grantPatientConsent,
      withdrawPatientConsent,
      saveAssessment,
      createAssessment,
      setObservation,
      setModuleStatus,
      setQuestionnaireAnswer,
      setProfessionalNote,
      setReportReviewed,
      setReportConfirmed,
      dataLoadState,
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
      persistState,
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
      loadTherapySessionsForPatient,
      setPreference,
      loadError,
      loaded,
    ],
  );

  return <DemoClinicalStore.Provider value={value}>{children}</DemoClinicalStore.Provider>;
}

export type { Store } from './DemoClinicalStore';
