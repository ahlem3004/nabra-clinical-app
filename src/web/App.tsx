import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  AdaptiveQuestionnaireScreen,
  AssessmentModuleRouteScreen,
  BreathinessFollowupScreen,
  ClinicalWorkspaceScreen,
} from './screens/AssessmentScreens';
import { DashboardScreen } from './screens/DashboardScreen';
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
      <Route path="/patients/new" element={<AddPatientScreen />} />
      <Route path="/patients/:patientId" element={<PatientProfileScreen />} />
      <Route path="/assessments/:assessmentId" element={<ClinicalWorkspaceScreen />} />
      <Route path="/assessments/:assessmentId/questionnaire" element={<AdaptiveQuestionnaireScreen />} />
      <Route path="/assessments/:assessmentId/questionnaire/breathy" element={<BreathinessFollowupScreen />} />
      <Route path="/assessments/:assessmentId/results" element={<ResultsAnalysisScreen />} />
      <Route path="/assessments/:assessmentId/comparison" element={<ClinicalProfileComparisonScreen />} />
      <Route path="/assessments/:assessmentId/severity" element={<SeverityAssessmentScreen />} />
      <Route path="/assessments/:assessmentId/:moduleId" element={<AssessmentModuleRouteScreen />} />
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
      <BrowserRouter>
        <ClinicalRoutes />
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
      <AuthGate>
        <ApiClinicalStoreProvider>
          <BrowserRouter>
            <ClinicalRoutes />
          </BrowserRouter>
        </ApiClinicalStoreProvider>
      </AuthGate>
    </AuthProvider>
  );
}

function AuthGate({ children }: PropsWithChildren) {
  const { status, session, clinicContextValid } = useAuth();

  if (status === 'loading') return <SessionSplash />;
  if (status === 'anonymous') return <LoginScreen />;
  if (!session) return <SessionSplash />;
  if (session.memberships.length === 0) return <NoClinicAccessScreen />;
  if (clinicContextValid === false) return <ClinicSelectScreen />;
  return <>{children}</>;
}

export function App() {
  return useApi ? <ApiApp /> : <DemoApp />;
}
