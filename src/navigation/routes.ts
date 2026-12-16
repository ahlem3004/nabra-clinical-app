import type { ClinicalStatus } from '../types/clinical';

export const DEMO_ASSESSMENT_ID = 'ASM-2026-104';
export const DEFAULT_PATIENT_ID = 'PAT-001';

export const routePaths = {
  dashboard: '/',
  patients: '/patients',
  /** Real clinical-assessments landing page (list of the clinic's assessments). */
  assessmentsList: '/assessments',
  /** Audio-analysis landing page (workflow guide + per-assessment results). */
  audioAnalysis: '/audio-analysis',
  /** Clinical files & reports landing page (per-assessment report + patient file links). */
  reportsList: '/reports',
  addPatient: '/patients/new',
  patient: (patientId: string) => `/patients/${encodeURIComponent(patientId)}`,
  /** V2 original 12-stage fiche (list + create) for a patient. */
  ficheList: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/fiche`,
  /** V2 fiche runner (one fiche evaluation, 12 original stages). */
  ficheRun: (patientId: string, ficheId: string) =>
    `/patients/${encodeURIComponent(patientId)}/fiche/${encodeURIComponent(ficheId)}`,
  /** V2 unified clinical-signs registry for a patient. */
  patientSigns: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/signes`,
  /** V2 clinical profiling (analyze → proposal → human decision) for a patient. */
  patientProfiling: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/profiling`,
  assessment: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}`,
  module: (assessmentId: string, moduleId: string) => `/assessments/${encodeURIComponent(assessmentId)}/${moduleId}`,
  questionnaire: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/questionnaire`,
  breathyFollowup: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/questionnaire/breathy`,
  results: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/results`,
  comparison: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/comparison`,
  severity: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/severity`,
  dysarthriaClassification: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/dysarthria-classification`,
  report: (assessmentId = DEMO_ASSESSMENT_ID) => `/reports/${encodeURIComponent(assessmentId)}`,
  therapy: '/therapy',
  settings: '/settings',
} as const;

// Sidebar labels lead to REAL landing pages for each section.
export const primaryNav = [
  { key: 'dashboard', label: 'لوحة التحكم', icon: 'view-dashboard-outline', href: routePaths.dashboard },
  { key: 'patients', label: 'المرضى', icon: 'account-multiple-outline', href: routePaths.patients },
  { key: 'assessments', label: 'التقييمات السريرية', icon: 'clipboard-text-outline', href: routePaths.assessmentsList },
  { key: 'voice', label: 'تحليل الصوت', icon: 'waveform', href: routePaths.audioAnalysis },
  { key: 'reports', label: 'الملفات والتقارير', icon: 'folder-multiple-outline', href: routePaths.reportsList },
  { key: 'therapy', label: 'متابعة العلاج', icon: 'trending-up', href: routePaths.therapy },
  { key: 'settings', label: 'الإعدادات', icon: 'cog-outline', href: routePaths.settings },
] as const;

export const statusText: Record<ClinicalStatus, string> = {
  completed: 'مكتمل',
  inProgress: 'قيد الإنجاز',
  draft: 'مسودة',
  notStarted: 'لم يبدأ',
  notAssessed: 'لم يتم التقييم',
};
