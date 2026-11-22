import { useLocalSearchParams } from 'expo-router';
import { AddPatientScreen } from '../../src/screens/PatientScreens';
export default function AddPatientRoute() { const { patientId } = useLocalSearchParams<{ patientId?: string }>(); return <AddPatientScreen patientId={patientId} />; }
