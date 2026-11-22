export type ClinicalStatus = 'completed' | 'inProgress' | 'draft' | 'notStarted' | 'notAssessed';

export interface DashboardStat {
  label: string;
  value: string;
  detail: string;
  icon: string;
  tone: 'blue' | 'teal' | 'amber' | 'slate';
}

export interface DemoPatient {
  id: string;
  displayName: string;
  lastActivity: string;
  status: ClinicalStatus;
}

export interface DemoAssessment {
  id: string;
  patientId: string;
  date: string;
  status: ClinicalStatus;
}
