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
  assessment: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}`,
  module: (assessmentId: string, moduleId: string) => `/assessments/${encodeURIComponent(assessmentId)}/${moduleId}`,
  questionnaire: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/questionnaire`,
  breathyFollowup: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/questionnaire/breathy`,
  results: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/results`,
  comparison: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/comparison`,
  severity: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/severity`,
  dysarthriaClassification: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/dysarthria-classification`,
  /** Phase 2.2-C: the ONE 12-stage clinical fiche of the assessment (flag-gated). */
  fiche: (assessmentId = DEMO_ASSESSMENT_ID) => `/assessments/${encodeURIComponent(assessmentId)}/fiche`,
  /** Phase 2.2-E: honest reports history for a patient (legacy + unified, flag-gated). */
  unifiedReports: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/reports`,
  /** Phase 2.3: read-only reference catalogue browser (65 signs / D01–D07 / 70 correspondences). */
  reference: '/reference',
  /** Phase 2.3: the patient's unified clinical-sign registry (evidence layer, flag-gated). */
  clinicalSigns: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/clinical-signs`,
  /** Phase 2.3: D01–D07 profiling decision support for a patient (flag-gated). */
  profiling: (patientId: string) => `/patients/${encodeURIComponent(patientId)}/profiling`,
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
  { key: 'reference', label: 'المرجع السريري', icon: 'information-outline', href: routePaths.reference },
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
