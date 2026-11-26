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
import { DemoClinicalStoreProvider } from './state/DemoClinicalStore';
import { ApiClinicalStoreProvider } from './state/ApiClinicalStore';

// When VITE_USE_API=true the app reads/writes the real NestJS/Prisma backend;
// otherwise it runs against the in-memory demo store.
const useApi = import.meta.env?.VITE_USE_API === 'true';
const StoreProvider = useApi ? ApiClinicalStoreProvider : DemoClinicalStoreProvider;

export function App() {
  return (
    <StoreProvider>
      <BrowserRouter>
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
      </BrowserRouter>
    </StoreProvider>
  );
}
