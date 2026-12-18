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
