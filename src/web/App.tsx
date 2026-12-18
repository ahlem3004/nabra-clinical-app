import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  GlobalTypingMotion,
  RouteTransitionContainer,
} from './components/MotionShell';
import {
  AdaptiveQuestionnaireScreen,
  AssessmentModuleRouteScreen,
  BreathinessFollowupScreen,
  ClinicalWorkspaceScreen,
} from './screens/AssessmentScreens';
import { UnifiedFicheScreen } from './screens/UnifiedFicheScreen';
import { UnifiedReportsScreen } from './screens/UnifiedReportsScreen';
import { ClinicalSignsRegistryScreen } from './screens/ClinicalSignsRegistryScreen';
import { ProfilingScreen } from './screens/ProfilingScreen';
import { ReferenceCatalogueScreen } from './screens/ReferenceCatalogueScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { VoiceRecordingScreen } from './screens/VoiceRecordingScreen';
import { DysarthriaClassificationScreen } from './screens/DysarthriaClassificationScreen';
import { AssessmentsListScreen } from './screens/AssessmentsListScreen';
import { AudioAnalysisScreen } from './screens/AudioAnalysisScreen';
import { ReportsListScreen } from './screens/ReportsListScreen';
import { SettingsScreen, TherapyTrackingScreen } from './screens/OperationalScreens';
import { AddPatientScreen, PatientDirectoryScreen, PatientProfileScreen } from './screens/PatientScreens';
import {
  ClinicalProfileComparisonScreen,
  ClinicalReportScreen,
  ResultsAnalysisScreen,
  SeverityAssessmentScreen,
} from './screens/ResultsScreens';
import {
  ClinicSelectScreen,
  NoClinicAccessScreen,
  SessionSplash,
} from './screens/SessionGateScreens';
import { LoginScreen } from './screens/LoginScreen';
import { BootstrapOwnerScreen } from './screens/BootstrapOwnerScreen';
import { DemoClinicalStoreProvider } from './state/DemoClinicalStore';
import { ApiClinicalStoreProvider } from './state/ApiClinicalStore';
import { AuthProvider, useAuth } from './state/AuthStore';
import { APP_MODE } from './state/appMode';
import type { PropsWithChildren } from 'react';

// Mode resolution is centralized in state/appMode.ts (experimental-data
// elimination mission): VITE_USE_API=true forces the real NestJS/Prisma
// backend behind the P2h authentication gate. The in-memory demo store is an
// explicitly opted-in development mode (dev server or VITE_ENABLE_DEMO=true)
// — a production build WITHOUT flags runs in API mode and shows honest
// connection/auth errors instead of silently serving demo patients.
const useApi = APP_MODE === 'api';

function ClinicalRoutes() {
  return (
    <Routes>
      <Route path="/" element={<DashboardScreen />} />
      <Route path="/patients" element={<PatientDirectoryScreen />} />
      <Route path="/assessments" element={<AssessmentsListScreen />} />
      <Route path="/audio-analysis" element={<AudioAnalysisScreen />} />
      <Route path="/patients/new" element={<AddPatientScreen />} />
      <Route path="/patients/:patientId" element={<PatientProfileScreen />} />
      <Route path="/assessments/:assessmentId" element={<ClinicalWorkspaceScreen />} />
      <Route path="/assessments/:assessmentId/fiche" element={<UnifiedFicheScreen />} />
      <Route path="/patients/:patientId/reports" element={<UnifiedReportsScreen />} />
      <Route path="/patients/:patientId/clinical-signs" element={<ClinicalSignsRegistryScreen />} />
      <Route path="/patients/:patientId/profiling" element={<ProfilingScreen />} />
      <Route path="/reference" element={<ReferenceCatalogueScreen />} />
      <Route path="/assessments/:assessmentId/voice" element={<VoiceRecordingScreen />} />
      <Route path="/assessments/:assessmentId/questionnaire" element={<AdaptiveQuestionnaireScreen />} />
      <Route path="/assessments/:assessmentId/questionnaire/breathy" element={<BreathinessFollowupScreen />} />
      <Route path="/assessments/:assessmentId/results" element={<ResultsAnalysisScreen />} />
      <Route path="/assessments/:assessmentId/comparison" element={<ClinicalProfileComparisonScreen />} />
      <Route path="/assessments/:assessmentId/severity" element={<SeverityAssessmentScreen />} />
      <Route path="/assessments/:assessmentId/dysarthria-classification" element={<DysarthriaClassificationScreen />} />
      <Route path="/assessments/:assessmentId/:moduleId" element={<AssessmentModuleRouteScreen />} />
      <Route path="/reports" element={<ReportsListScreen />} />
      <Route path="/reports/:assessmentId" element={<ClinicalReportScreen />} />
      <Route path="/therapy" element={<TherapyTrackingScreen />} />
      <Route path="/settings" element={<SettingsScreen />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function DemoApp() {
  return (
    <DemoClinicalStoreProvider>
      <GlobalTypingMotion />
      <BrowserRouter>
        <RouteTransitionContainer>
          <ClinicalRoutes />
        </RouteTransitionContainer>
      </BrowserRouter>
    </DemoClinicalStoreProvider>
  );
}

/**
 * P2h protected-route gate: cookie-based session restore first; anonymous
 * users see only the login screen; authenticated users without a usable
 * clinic context must pick a clinic (or see the no-access notice). Clinical
 * screens — and their data store — mount ONLY for a fully authorized
 * session, and the backend remains the sole authorization authority.
 */
function ApiApp() {
  return (
    <AuthProvider>
      {/* Provider hoisted ABOVE the auth gate (blank-page fix): the pre-auth
        screens (SessionSplash / LoginScreen / ClinicSelectScreen /
        NoClinicAccessScreen) render via shared components (Icon,
        useTranslation) that read the clinical-store context. Previously they
        mounted OUTSIDE any store provider and threw "useDemoClinicalStore
        must be used within DemoClinicalStoreProvider" — with no error
        boundary that unmounted the whole tree: a blank page on every
        API-mode start (this is what production/Vercel hit once builds default
        to API mode). The provider itself is auth-aware: it loads only for an
        authenticated session with a usable clinic and clears clinical state
        on logout, so no records survive a login switch. */}
      <ApiClinicalStoreProvider>
        <GlobalTypingMotion />
        <AuthGate>
          <BrowserRouter>
            <RouteTransitionContainer>
              <ClinicalRoutes />
            </RouteTransitionContainer>
          </BrowserRouter>
        </AuthGate>
      </ApiClinicalStoreProvider>
    </AuthProvider>
  );
}

export function AuthGate({ children }: PropsWithChildren) {
  const { status, session, clinicContextValid, bootstrapRequired } = useAuth();
  const screen = preAuthScreenFor(status, session, clinicContextValid, bootstrapRequired);
  switch (screen) {
    case 'splash':
      return <SessionSplash />;
    case 'bootstrap':
      return <BootstrapOwnerScreen />;
    case 'login':
      return <LoginScreen />;
    case 'no-clinic':
      return <NoClinicAccessScreen />;
    case 'clinic-select':
      return <ClinicSelectScreen />;
    case 'app':
      return <>{children}</>;
  }
}

/**
 * Pure pre-auth gate decision (unit-tested): which screen the auth gate
 * renders for the given auth state. The initial-owner bootstrap screen
 * appears ONLY when the backend's /auth/status reports the one-shot
 * bootstrap is still open (no owner exists) — never after setup, and never
 * on a status-probe failure (fail closed to login).
 */
export function preAuthScreenFor(
  status: 'loading' | 'authenticated' | 'anonymous',
  session: { memberships: unknown[] } | null,
  clinicContextValid: boolean | null,
  bootstrapRequired: boolean,
): 'splash' | 'bootstrap' | 'login' | 'no-clinic' | 'clinic-select' | 'app' {
  if (status === 'loading') return 'splash';
  if (status === 'anonymous') return bootstrapRequired ? 'bootstrap' : 'login';
  if (!session) return 'splash';
  if (session.memberships.length === 0) return 'no-clinic';
  if (clinicContextValid === false) return 'clinic-select';
  return 'app';
}

export function App() {
  return useApi ? <ApiApp /> : <DemoApp />;
}
