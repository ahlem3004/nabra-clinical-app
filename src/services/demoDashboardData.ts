import type { DemoAssessment, DemoPatient, DashboardStat } from '../types/dashboard';

// Clearly labelled presentation data only. This module is not a backend connection.
export const dashboardStats: DashboardStat[] = [
  { label: 'إجمالي المرضى', value: '48', detail: 'ملف مسجل', icon: 'account-group-outline', tone: 'blue' },
  { label: 'التقييمات المكتملة', value: '124', detail: 'مكتمل', icon: 'check-circle-outline', tone: 'teal' },
  { label: 'التقييمات قيد الإنجاز', value: '7', detail: 'قيد المتابعة', icon: 'progress-clock', tone: 'amber' },
  { label: 'التقارير', value: '96', detail: 'تقرير صادر', icon: 'file-chart-outline', tone: 'slate' },
];

export const demoPatients: DemoPatient[] = [
  { id: 'PAT-001', displayName: 'سارة م. (تجريبي)', lastActivity: '2026-11-20', status: 'completed' },
  { id: 'PAT-002', displayName: 'كريم ب. (تجريبي)', lastActivity: '2026-11-19', status: 'inProgress' },
  { id: 'PAT-003', displayName: 'نادية ح. (تجريبي)', lastActivity: '2026-11-18', status: 'completed' },
  { id: 'PAT-004', displayName: 'يوسف ع. (تجريبي)', lastActivity: '2026-11-15', status: 'draft' },
];

export const demoAssessments: DemoAssessment[] = [
  { id: 'ASM-2026-104', patientId: 'PAT-001', date: '2026-11-20', status: 'completed' },
  { id: 'ASM-2026-103', patientId: 'PAT-002', date: '2026-11-19', status: 'inProgress' },
  { id: 'ASM-2026-102', patientId: 'PAT-003', date: '2026-11-18', status: 'completed' },
  { id: 'ASM-2026-101', patientId: 'PAT-004', date: '2026-11-15', status: 'draft' },
];

export const workflowCounts = [
  { label: 'مكتمل', value: 124, color: '#0F766E' },
  { label: 'قيد الإنجاز', value: 7, color: '#B45309' },
  { label: 'مسودة', value: 12, color: '#475569' },
] as const;
