/**
 * V2 original 12-stage fiche API client (Cahier des charges V2.0).
 *
 * Mirrors the backend contracts exactly (backend/src/profiling/fiche.*.ts):
 *
 *   GET  /fiche/content                       → the original stage/item content
 *   POST /fiche/evaluations                   → create (BROUILLON)
 *   GET  /fiche/evaluations?patientId=…       → list for a patient
 *   GET  /fiche/evaluations/:ficheId          → detail incl. saved stage rows
 *   PUT  /fiche/evaluations/:id/stages/:no    → save one stage (draft/resume)
 *   POST /fiche/evaluations/:id/complete      → explicit completion (NOT clinical validation)
 *
 * Item labels are bilingual BY CONSTRUCTION (the backend content module
 * carries the original French and Arabic wording verbatim) — nothing here
 * invents or re-translates clinical content.
 */
import { api } from './api';

export type FicheControlDto =
  | { kind: 'single'; options: { value: string; labelFr: string; labelAr?: string }[] }
  | { kind: 'multi'; options: { value: string; labelFr: string; labelAr?: string }[] }
  | { kind: 'text'; multiline?: boolean }
  | { kind: 'number'; unit?: string }
  | { kind: 'recording'; instructionFr: string }
  | { kind: 'pending-list'; noteFr: string }
  | { kind: 'pending-image'; noteFr: string };

export interface FicheItemDto {
  id: string;
  labelFr: string;
  labelAr?: string;
  control: FicheControlDto;
  pendingSource?: boolean;
}

export interface FicheSectionDto {
  id: string;
  titleFr?: string;
  titleAr?: string;
  items: FicheItemDto[];
}

export interface FicheStageDto {
  stageNo: number;
  key: string;
  titleFr: string;
  titleAr: string;
  sections: FicheSectionDto[];
}

export interface FicheContentResponse {
  stages: FicheStageDto[];
  note: string;
}

export interface FicheEvaluationDto {
  id: string;
  clinicId: string;
  patientId: string;
  clinicianMembershipId: string;
  statut: string;
  dateEvaluation: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface FicheStageRowDto {
  stageNo: number;
  stageKey: string;
  responses: Record<string, unknown>;
  completed: boolean;
  updatedAt: string;
}

export interface FicheDetailDto extends FicheEvaluationDto {
  stages: FicheStageRowDto[];
}

export function fetchFicheContent(): Promise<FicheContentResponse> {
  return api.get<FicheContentResponse>('/fiche/content');
}

export function createFicheEvaluation(patientId: string): Promise<FicheEvaluationDto> {
  return api.post<FicheEvaluationDto>('/fiche/evaluations', { patientId });
}

export function listFicheEvaluations(patientId: string): Promise<FicheEvaluationDto[]> {
  return api.get<FicheEvaluationDto[]>(`/fiche/evaluations?patientId=${encodeURIComponent(patientId)}`);
}

export function fetchFicheEvaluation(ficheId: string): Promise<FicheDetailDto> {
  return api.get<FicheDetailDto>(`/fiche/evaluations/${encodeURIComponent(ficheId)}`);
}

export function saveFicheStage(
  ficheId: string,
  stageNo: number,
  responses: Record<string, unknown>,
  completed: boolean,
): Promise<{ ficheId: string; stageNo: number; completed: boolean; updatedAt: string }> {
  return api.put(`/fiche/evaluations/${encodeURIComponent(ficheId)}/stages/${stageNo}`, {
    responses,
    completed,
  });
}

export function completeFicheEvaluation(ficheId: string): Promise<FicheEvaluationDto> {
  return api.post<FicheEvaluationDto>(`/fiche/evaluations/${encodeURIComponent(ficheId)}/complete`);
}
