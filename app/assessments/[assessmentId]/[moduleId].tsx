import { useLocalSearchParams } from 'expo-router';
import { AssessmentModuleScreen, ClinicalSignsSummaryScreen, type ModuleId } from '../../../src/screens/AssessmentScreens';
export default function AssessmentModuleRoute() { const { assessmentId, moduleId } = useLocalSearchParams<{ assessmentId: string; moduleId: string }>(); return moduleId === 'clinical-signs' ? <ClinicalSignsSummaryScreen assessmentId={assessmentId} /> : <AssessmentModuleScreen assessmentId={assessmentId} moduleId={moduleId as ModuleId} />; }
