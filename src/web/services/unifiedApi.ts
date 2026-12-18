/**
 * Unified clinical workflow API client (Phase 2.2-C — 12-stage fiche).
 *
 * Mirrors the backend DTOs exactly. All routes exist ONLY when the backend
 * runs with UNIFIED_CLINICAL_WORKFLOW_ENABLED=true — a 404 (ApiError.status
 * === 404) means the feature is disabled in this deployment and the UI shows
 * an honest "unavailable" notice (never a simulated fiche). Credentials are
 * sent by the shared api helper (HTTP-only sid cookie; same-origin /api
 * proxy; Bearer fallback handled centrally).
 */
import { api, ApiError } from './api';

export interface FicheOption {
  value: string;
  labelFr: string;
  labelAr?: string;
}

export type FicheControl =
  | { kind: 'single'; options: FicheOption[] }
  | { kind: 'multi'; options: FicheOption[] }
  | { kind: 'text'; multiline?: boolean }
  | { kind: 'number'; unit?: string }
  | { kind: 'recording'; instructionFr: string }
  | { kind: 'pending-list'; noteFr: string }
  | { kind: 'pending-image'; noteFr: string };

export interface FicheItem {
  id: string;
  labelFr: string;
  labelAr?: string;
  control: FicheControl;
  pendingSource?: boolean;
}

export interface FicheSection {
  id: string;
  titleFr?: string;
  titleAr?: string;
  items: FicheItem[];
}

export interface FicheStage {
  stageNo: number;
  key: string;
  titleFr: string;
  titleAr: string;
  sections: FicheSection[];
}

export interface FicheContentResponse {
  stages: FicheStage[];
  stageCount: number;
  stageNos: number[];
}

export interface FicheStageRowDto {
  stageNo: number;
  completed: boolean;
  responses: Record<string, unknown> | null;
  updatedByMembershipId: string;
  updatedAt: string;
}

export interface FicheStateResponse {
  assessmentId: string;
  ficheId: string;
  status: 'BROUILLON' | 'TERMINEE';
  openedAt: string;
  terminatedAt: string | null;
  reopenedAt: string | null;
  reopenCount: number;
  rows: FicheStageRowDto[];
  stageNos: number[];
}

export function isFeatureUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export async function fetchFicheContent(assessmentId: string): Promise<FicheContentResponse> {
  return api.get<FicheContentResponse>(
    `/assessments/${encodeURIComponent(assessmentId)}/fiche/content`,
  );
}

export async function fetchFiche(assessmentId: string): Promise<FicheStateResponse> {
  return api.get<FicheStateResponse>(`/assessments/${encodeURIComponent(assessmentId)}/fiche`);
}

export async function saveFicheStage(
  assessmentId: string,
  stageNo: number,
  responses: Record<string, unknown>,
): Promise<{ stageNo: number; saved: boolean }> {
  return api.put<{ stageNo: number; saved: boolean }>(
    `/assessments/${encodeURIComponent(assessmentId)}/fiche/stages/${stageNo}`,
    { responses },
  );
}

export async function completeFicheStage(
  assessmentId: string,
  stageNo: number,
): Promise<{ stageNo: number; completed: boolean }> {
  return api.post<{ stageNo: number; completed: boolean }>(
    `/assessments/${encodeURIComponent(assessmentId)}/fiche/stages/${stageNo}/complete`,
  );
}

export async function terminateFiche(
  assessmentId: string,
): Promise<{ ficheId: string; status: string }> {
  return api.post<{ ficheId: string; status: string }>(
    `/assessments/${encodeURIComponent(assessmentId)}/fiche/terminate`,
  );
}

export async function reopenFiche(
  assessmentId: string,
): Promise<{ ficheId: string; status: string; reopenCount: number }> {
  return api.post<{ ficheId: string; status: string; reopenCount: number }>(
    `/assessments/${encodeURIComponent(assessmentId)}/fiche/reopen`,
  );
}

// ---------------------------------------------------------------------------
// Phase 2.2-E — unified reports & history
// ---------------------------------------------------------------------------

export interface ReportHistoryRowDto {
  id: string;
  assessmentId: string;
  version: number;
  status: 'DRAFT' | 'FINALIZED';
  /** 1 = legacy snapshot (historical, preserved verbatim); 2 = unified. */
  snapshotVersion: number;
  kind: 'LEGACY' | 'UNIFIED';
  conclusion: string | null;
  generatedAt: string;
  finalizedAt: string | null;
  finalizedByMembershipId: string | null;
}

export interface UnifiedReportDto {
  id: string;
  assessmentId: string;
  version: number;
  status: 'DRAFT' | 'FINALIZED';
  snapshotVersion: number;
  snapshot: Record<string, unknown>;
  conclusion: string | null;
  recommendations: string | null;
  generatedAt: string;
  finalizedAt: string | null;
  finalizedByMembershipId: string | null;
}

export async function fetchReportHistory(patientId: string): Promise<ReportHistoryRowDto[]> {
  return api.get<ReportHistoryRowDto[]>(
    `/patients/${encodeURIComponent(patientId)}/reports/history`,
  );
}

export async function createUnifiedReportDraft(
  assessmentId: string,
): Promise<UnifiedReportDto> {
  return api.post<UnifiedReportDto>(
    `/assessments/${encodeURIComponent(assessmentId)}/reports/unified-draft`,
  );
}

export async function fetchReport(reportId: string): Promise<UnifiedReportDto> {
  return api.get<UnifiedReportDto>(`/reports/${encodeURIComponent(reportId)}`);
}

/** Shared finalize contract (clinician conclusion required; frozen forever). */
export async function finalizeReport(
  reportId: string,
  payload: { confirmed: boolean; conclusion: string; recommendations?: string },
): Promise<UnifiedReportDto> {
  return api.post<UnifiedReportDto>(`/reports/${encodeURIComponent(reportId)}/finalize`, payload);
}

// ---------------------------------------------------------------------------
// Phase 2.2-B API — unified clinical-sign registry (patient-scoped)
// ---------------------------------------------------------------------------

export type RegistryStatus = 'PRESENT' | 'ABSENT_AFTER_ASSESSMENT' | 'NOT_EVALUATED' | 'UNKNOWN';

export interface RegistrySignRowDto {
  signCode: string;
  category: string;
  nomFr: string;
  observationType: string;
  currentStatus: RegistryStatus | null;
  statusAsOf: string | null;
  lastEventSeq: number;
  lastStatusEventSeq: number | null;
  lastConfirmedEventId: string | null;
  lastConfirmedAt: string | null;
  confirmedByMembershipId: string | null;
}

export interface RegistryResponseDto {
  patientId: string;
  signs: RegistrySignRowDto[];
}

export interface RegistryEventDto {
  id: string;
  eventSeq: number;
  eventType: string;
  observedStatus: RegistryStatus | null;
  documentedAt: string;
  confirmsEventId: string | null;
  clearsEventId: string | null;
  reasonEventId: string | null;
  supersedesEventId: string | null;
}

export interface RegistryTimelineDto {
  signCode: string;
  category: string;
  nomFr: string;
  events: RegistryEventDto[];
}

export async function fetchClinicalRegistry(patientId: string): Promise<RegistryResponseDto> {
  return api.get<RegistryResponseDto>(
    `/patients/${encodeURIComponent(patientId)}/clinical-signs`,
  );
}

export async function fetchSignTimeline(
  patientId: string,
  signCode: string,
): Promise<RegistryTimelineDto> {
  return api.get<RegistryTimelineDto>(
    `/patients/${encodeURIComponent(patientId)}/clinical-signs/${encodeURIComponent(signCode)}/timeline`,
  );
}

export async function observeClinicalSign(
  patientId: string,
  payload: {
    signCode: string;
    status: Exclude<RegistryStatus, 'UNKNOWN'>;
    sourcesObservation: string[];
    originType: 'DIRECT_ENTRY' | 'ASSESSMENT_TASK' | 'ASSESSMENT_OBSERVATION';
    note?: string;
  },
): Promise<RegistryEventDto> {
  return api.post<RegistryEventDto>(
    `/patients/${encodeURIComponent(patientId)}/clinical-signs/observations`,
    payload,
  );
}

export async function confirmClinicalObservation(
  patientId: string,
  confirmsEventId: string,
): Promise<RegistryEventDto> {
  return api.post<RegistryEventDto>(
    `/patients/${encodeURIComponent(patientId)}/clinical-signs/confirmations`,
    { confirmsEventId },
  );
}

// ---------------------------------------------------------------------------
// Phase 2.2-D API — D01–D07 profiling (decision support, never a diagnosis)
// ---------------------------------------------------------------------------

export interface ProfilingEvidenceDto {
  signCode: string;
  observationEventId: string;
  confirmedEventId: string;
  status: 'PRESENT';
  sources: string[];
  documentedAt: string;
  confirmedAt: string;
  confirmedByMembershipId: string;
}

export interface ProfilingProposalDto {
  typeCode: string;
  matchedSignCodes: string[];
  missingSignCodes: string[];
  matchedCount: number;
  correspondenceCount: number;
}

export interface ProfilingDecisionDto {
  id: string;
  resultId: string;
  decision: 'VALIDATED' | 'MODIFIED' | 'REFUSED';
  decidedTypeCode: string | null;
  comment: string | null;
  decidedByMembershipId: string;
  decidedAt: string;
}

export interface ProfilingResultDto {
  id: string;
  patientId: string;
  engineVersion: string;
  evidenceSnapshot: ProfilingEvidenceDto[];
  activatedTypesSnapshot: unknown;
  proposals: ProfilingProposalDto[];
  blockedReason: string | null;
  requiresClinicalReview: boolean;
  computedByMembershipId: string;
  computedAt: string;
  decision: ProfilingDecisionDto | null;
}

export async function runProfiling(patientId: string): Promise<ProfilingResultDto> {
  return api.post<ProfilingResultDto>(
    `/patients/${encodeURIComponent(patientId)}/profiling/run`,
  );
}

export async function fetchProfilingResults(patientId: string): Promise<ProfilingResultDto[]> {
  return api.get<ProfilingResultDto[]>(`/patients/${encodeURIComponent(patientId)}/profiling`);
}

export async function decideProfiling(
  patientId: string,
  resultId: string,
  payload: { decision: 'VALIDATED' | 'MODIFIED' | 'REFUSED'; decidedTypeCode?: string | null; comment?: string | null },
): Promise<ProfilingDecisionDto> {
  return api.post<ProfilingDecisionDto>(
    `/patients/${encodeURIComponent(patientId)}/profiling/${encodeURIComponent(resultId)}/decision`,
    payload,
  );
}

// ---------------------------------------------------------------------------
// Phase 2.3 API — read-only reference catalogue (65 signs / 7 types / 70
// proposed correspondences, all carrying their pending/validated status)
// ---------------------------------------------------------------------------

export interface ReferenceSignDto {
  code: string;
  category: string;
  nomFr: string;
  nomAr: string | null;
  definitionFr: string | null;
  definitionAr: string | null;
  observationType: string;
  validationStatus: string;
}

export interface ReferenceTypeDto {
  code: string;
  nomFr: string;
  nomAr: string | null;
  descriptionFr: string | null;
  descriptionAr: string | null;
  derivesFromCombinations: boolean;
  validationStatus: string;
}

export interface ReferenceCorrespondenceDto {
  id: string;
  nature: string;
  justification: string | null;
  validationStatus: string;
  signDefinition: { code: string; category: string; nomFr: string };
  typeDefinition: { code: string; nomFr: string };
  activations: { status: string; activatedAt: string | null }[];
}

export async function fetchReferenceSigns(): Promise<ReferenceSignDto[]> {
  return api.get<ReferenceSignDto[]>('/reference/signs');
}

export async function fetchReferenceTypes(): Promise<ReferenceTypeDto[]> {
  return api.get<ReferenceTypeDto[]>('/reference/types');
}

export async function fetchReferenceCorrespondences(): Promise<ReferenceCorrespondenceDto[]> {
  return api.get<ReferenceCorrespondenceDto[]>('/reference/correspondences');
}
