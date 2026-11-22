import { useLocalSearchParams } from 'expo-router';
import { AdaptiveQuestionnaireScreen } from '../../../../src/screens/AssessmentScreens';
export default function QuestionnaireRoute() { const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>(); return <AdaptiveQuestionnaireScreen assessmentId={assessmentId} />; }
