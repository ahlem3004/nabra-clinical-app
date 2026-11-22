import { useLocalSearchParams } from 'expo-router';
import { ResultsAnalysisScreen } from '../../../src/screens/ResultsScreens';
export default function ResultsRoute() { const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>(); return <ResultsAnalysisScreen assessmentId={assessmentId} />; }
