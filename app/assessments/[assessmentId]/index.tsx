import { useLocalSearchParams } from 'expo-router';
import { ClinicalWorkspaceScreen } from '../../../src/screens/AssessmentScreens';
export default function AssessmentRoute() { const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>(); return <ClinicalWorkspaceScreen assessmentId={assessmentId} />; }
