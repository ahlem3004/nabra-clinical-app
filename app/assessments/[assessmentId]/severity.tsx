import { useLocalSearchParams } from 'expo-router';
import { SeverityAssessmentScreen } from '../../../src/screens/ResultsScreens';
export default function SeverityRoute() { const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>(); return <SeverityAssessmentScreen assessmentId={assessmentId} />; }
