export type ClinicalStatus = 'completed' | 'inProgress' | 'draft' | 'notStarted' | 'notAssessed';
export type ObservationValue = 'observed' | 'notObserved' | 'notAssessed' | 'unknown' | string;

export interface PatientRecord {
  id: string;
  /** Human-readable patient code (backend `patientCode`). Display only —
   *  API calls MUST use `id` (the backend UUID). Demo records keep code == id. */
  code: string;
  displayName: string;
  birthDate: string;
  sex: 'female' | 'male' | 'unspecified';
  phone: string;
  email: string;
  address: string;
  consultReason: string;
  referralReason: string;
  medicalHistory: string;
  priorConditions: string;
  medications: string;
  neurologicalHistory: string;
  knownDiagnosis: string;
  knownLesionLocation: string;
  knownCause: string;
  specialistNotes: string;
  // ---- Structured intake selections (sections 2-4 of the original intake
  // document). Codes only; the Arabic/French labels live in the form.
  consultReasonOptions: string[];
  medicalConditions: string[];
  symptomOnsetDate: string;
  medicalEvaluation: string;
  medicalExams: string;
  imagingModalities: string[];
  imagingReport: string;
  // Orthophoniste associated with the file at creation (API mode only;
  // '' in demo mode — the local model has no authenticated clinician).
  clinicianName: string;
  audioConsent: boolean;
  clinicalDataConsent: boolean;
  active: boolean;
  lastActivity: string;
  demo: boolean;
}

/** Consent types mirrored from the backend CreateConsentDto enum. */
export type ConsentType = 'DATA_PROCESSING' | 'AUDIO_RECORDING';

/** Consent status values mirrored from the backend Consent model. */
export type ConsentStatusValue = 'GRANTED' | 'WITHDRAWN';

/**
 * One consent record for a patient. Field set mirrors the backend Consent
 * model exactly (id, consentType, status, grantedAt, withdrawnAt, expiresAt,
 * recordedByMembershipId) — the app does NOT capture signatures or consent
 * document versions, and records here are not legal proof of consent.
 * `demo` distinguishes in-memory demo records from persisted API records.
 */
export interface ConsentRecord {
  id: string;
  consentType: ConsentType;
  status: ConsentStatusValue;
  grantedAt: string;
  withdrawnAt: string | null;
  expiresAt: string | null;
  demo: boolean;
}

export interface AssessmentRecord {
  id: string;
  patientId: string;
  date: string;
  status: ClinicalStatus;
  /** Number of reports persisted for this assessment (backend `_count.reports`; demo fixtures omit it). */
  reportCount?: number;
}

export interface TherapySession {
  id: string;
  patientId: string;
  date: string;
  durationMinutes: string;
  goals: string;
  exercise: string;
  repetitions: string;
  notes: string;
  followUpDate: string;
  recordingConsent: boolean;
  demo: boolean;
}

export interface DSPMeasurement {
  id: string;
  name: string;
  value: string;
  unit: string;
  sourceRecording: string;
  state: 'example' | 'unavailable' | 'pending' | 'failed';
}

export interface ProfessionalPreferences {
  locale: 'ar' | 'fr' | 'en';
  appearance: 'light' | 'dark';
  highContrast: boolean;
  microphoneConsentRequired: boolean;
  exportBackup: boolean;
  notifications: boolean;
}

export interface PatientFormValues extends Omit<PatientRecord, 'id' | 'code' | 'lastActivity' | 'demo' | 'active'> {}
