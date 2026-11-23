import { useLocalSearchParams } from 'expo-router';
import { BreathinessFollowupScreen } from '../../../../src/screens/AssessmentScreens';
export default function BreathinessRoute() { const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>(); return <BreathinessFollowupScreen assessmentId={assessmentId} />; }
