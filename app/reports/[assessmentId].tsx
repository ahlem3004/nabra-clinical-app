import { useLocalSearchParams } from 'expo-router';
import { ClinicalReportScreen } from '../../src/screens/ResultsScreens';
export default function ReportRoute() { const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>(); return <ClinicalReportScreen assessmentId={assessmentId} />; }
