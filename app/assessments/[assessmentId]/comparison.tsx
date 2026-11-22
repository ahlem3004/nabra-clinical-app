import { useLocalSearchParams } from 'expo-router';
import { ClinicalProfileComparisonScreen } from '../../../src/screens/ResultsScreens';
export default function ComparisonRoute() { const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>(); return <ClinicalProfileComparisonScreen assessmentId={assessmentId} />; }
