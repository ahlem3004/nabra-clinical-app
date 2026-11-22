import { useLocalSearchParams } from 'expo-router';
import { PatientProfileScreen } from '../../src/screens/PatientScreens';
export default function PatientRoute() { const { patientId } = useLocalSearchParams<{ patientId: string }>(); return <PatientProfileScreen patientId={patientId} />; }
