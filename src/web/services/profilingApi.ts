/**
 * V2 clinical profiling API client (Cahier des charges V2.0).
 *
 * Mirrors the backend contracts exactly (backend/src/profiling/*.controller.ts):
 *
 *   GET  /clinical/dictionary                          → unified 65-sign dictionary
 *        (deliberately does NOT expose sign→type mappings: the selection
 *         interface must never reveal the associated dysarthria types)
 *   GET  /clinical/correspondences                     → documented mappings + validation status
 *   POST /clinical/correspondences/:id/decision        → activation workflow (OWNER/ORTHOPHONIST)
 *   GET/PUT /clinical/patients/:id/signes              → patient sign registry (dedup, 4 statuses)
 *   POST /clinical/patients/:id/signes/:signId/confirm → Valide_Par_Orthophoniste
 *   POST /clinical/patients/:id/profiling/analyze      → run the rule-based engine
 *   GET  /clinical/patients/:id/profiling/results      → history
 *   GET  /clinical/profiling/results/:resultId         → frozen proposal + human decision + history
 *   POST /clinical/profiling/results/:resultId/decision→ Valider / Modifier / Refuser
 *
 * The engine output is a decision-SUPPORT snapshot (no scores, no
 * probabilities); the orthophoniste's decision is stored separately and is
 * final. Roles are enforced by the backend — UI errors surface verbatim.
 */
import { api } from './api';

export interface DictionaryCategoryDto {
  code: string;
  fr: string;
  ar: string;
  typeObservation: string;
}

export interface DictionarySignDto {
  signId: string;
  categorie: string;
  nomFr: string;
  nomAr: string | null;
  definitionFr: string | null;
  definitionAr: string | null;
  typeObservation: string;
  statutValidation: string;
  actif: boolean;
}

export interface DictionaryTypeDto {
  typeId: string;
  nomFr: string;
  nomAr: string;
  descriptionFr: string | null;
  descriptionAr: string | null;
  deriveDeCombinaisons: boolean;
  actif: boolean;
}

export interface DictionaryResponse {
  categories: DictionaryCategoryDto[];
  signs: DictionarySignDto[];
  types: DictionaryTypeDto[];
  pendingArLabels: number;
  pendingValidation: number;
  note: string;
}

export interface CorrespondenceDto {
  id: string;
  signId: string;
  typeId: string;
  natureAssociation: string;
  justification: string | null;
  referenceKey: string;
  statutValidation: string;
  version: number;
  valideAt: string | null;
  nomFr: string;
  nomAr: string | null;
  categorie: string;
  typeNomFr: string;
  typeNomAr: string;
}

export type StatutCliniqueValue = 'PRESENT' | 'ABSENT' | 'A_CONFIRMER' | 'NON_EVALUATED';

export interface PatientSigneDto {
  id: string;
  clinicId: string;
  patientId: string;
  signId: string;
  statutClinique: StatutCliniqueValue;
  localisation: string | null;
  lateralite: string | null;
  temporalite: string | null;
  contexte: string | null;
  sourcesObservation: string[];
  commentaire: string | null;
  dateObservation: string;
  valideParMembershipId: string | null;
  valideAt: string | null;
  updatedAt: string;
}

export interface UpsertPatientSignePayload {
  signId: string;
  statutClinique: StatutCliniqueValue;
  localisation?: string;
  lateralite?: string;
  temporalite?: string;
  contexte?: string;
  sourcesObservation?: string[];
  commentaire?: string;
}

// ---- Engine suggestion (mirrors nabra-profiling-1.0.0 output) ----

export interface SupportingSignDto {
  signId: string;
  nomFr: string;
  categorie: string;
  sourcesObservation: string[];
  sharedWith: string[];
}

export interface ProfilingProposalDto {
  typeId: string;
  nomFr: string;
  nomAr: string;
  compatibility: 'STRONG' | 'MODERATE';
  signesSoutenant: SupportingSignDto[];
  categoriesSpannues: string[];
  signesAbsents: { signId: string; nomFr: string }[];
  signesNonEvalues: { signId: string; nomFr: string }[];
  conditionsCliniques: { amrSmr: string | null; note: string };
  referenceKey: string;
  ruleVersion: number;
  justification: { ar: string; fr: string; en: string };
}

export interface ProfilingSuggestionDto {
  algorithmVersion: string;
  proposals: ProfilingProposalDto[];
  mixedPossibility: { types: string[]; note: { ar: string; fr: string; en: string } } | null;
  indeterminate: boolean;
  indeterminateLabel: string | null;
  insuffisants: { typeId: string; nomFr: string; signesSoutenant: SupportingSignDto[]; raison: string }[];
  elementsAConfirmer: { signId: string; nomFr: string; sourcesObservation: string[] }[];
  donneesManquantes: { signId: string; nomFr: string; typeIds: string[] }[];
  signesHorsCorrespondances: { signId: string; nomFr: string }[];
  amrSmrContext: {
    amr: { vitesse?: string; regularite?: string; precision?: string; amplitude?: string } | null;
    smr: { vitesse?: string; regularite?: string; precision?: string; coordination?: string } | null;
  } | null;
  summary: { ar: string; fr: string; en: string };
  disclaimer: { ar: string; fr: string; en: string };
  requiresClinicalReview: true;
}

export interface AnalyzeResponse {
  resultId: string;
  statutProfil: string;
  suggestion: ProfilingSuggestionDto;
}

export interface ProfilingResultRowDto {
  id: string;
  clinicId: string;
  patientId: string;
  ficheEvaluationId: string | null;
  typePropose: string | null;
  statutProfil: string;
  typeFinal: string | null;
  commentaire: string | null;
  orthophonisteMembershipId: string;
  engineAlgorithmVersion: string | null;
  dateProfilage: string;
  decidedAt: string | null;
}

export interface ProfilingResultDetailDto extends ProfilingResultRowDto {
  justification: ProfilingSuggestionDto;
  history: {
    action: string;
    fromStatut: string | null;
    toStatut: string | null;
    actorMembershipId: string | null;
    commentaire: string | null;
    createdAt: string;
  }[];
  signHistory: {
    action: string;
    signId: string;
    fromStatut: string | null;
    toStatut: string | null;
    actorMembershipId: string | null;
    createdAt: string;
  }[];
}

export interface DecisionHistoryEntryDto {
  action: string;
  fromStatut: string | null;
  toStatut: string | null;
  actorMembershipId: string | null;
  commentaire: string | null;
  createdAt: string;
}

// ---- Calls ----

export function fetchDictionary(): Promise<DictionaryResponse> {
  return api.get<DictionaryResponse>('/clinical/dictionary');
}

export function fetchCorrespondences(): Promise<{ correspondences: CorrespondenceDto[] }> {
  return api.get<{ correspondences: CorrespondenceDto[] }>('/clinical/correspondences');
}

export function decideCorrespondence(
  correspondenceId: string,
  decision: 'VALIDATED' | 'REJECTED',
  commentaire?: string,
): Promise<{ id: string; statutValidation: string }> {
  return api.post(`/clinical/correspondences/${encodeURIComponent(correspondenceId)}/decision`, {
    decision,
    commentaire,
  });
}

export function fetchPatientSignes(patientId: string): Promise<PatientSigneDto[]> {
  return api.get<PatientSigneDto[]>(`/clinical/patients/${encodeURIComponent(patientId)}/signes`);
}

export function upsertPatientSigne(patientId: string, payload: UpsertPatientSignePayload): Promise<PatientSigneDto> {
  return api.put<PatientSigneDto>(`/clinical/patients/${encodeURIComponent(patientId)}/signes`, payload);
}

export function confirmPatientSigne(patientId: string, signId: string, commentaire?: string): Promise<PatientSigneDto> {
  return api.post<PatientSigneDto>(
    `/clinical/patients/${encodeURIComponent(patientId)}/signes/${encodeURIComponent(signId)}/confirm`,
    { commentaire },
  );
}

export function analyzeProfile(patientId: string, ficheEvaluationId?: string): Promise<AnalyzeResponse> {
  return api.post<AnalyzeResponse>(`/clinical/patients/${encodeURIComponent(patientId)}/profiling/analyze`, {
    ficheEvaluationId,
  });
}

export function fetchProfilingResults(patientId: string): Promise<ProfilingResultRowDto[]> {
  return api.get<ProfilingResultRowDto[]>(`/clinical/patients/${encodeURIComponent(patientId)}/profiling/results`);
}

export function fetchProfilingResult(resultId: string): Promise<ProfilingResultDetailDto> {
  return api.get<ProfilingResultDetailDto>(`/clinical/profiling/results/${encodeURIComponent(resultId)}`);
}

export function decideProfilingResult(
  resultId: string,
  payload: { action: 'VALIDATE' | 'MODIFY' | 'REFUSE'; typeFinal?: string; commentaire?: string },
): Promise<ProfilingResultRowDto> {
  return api.post<ProfilingResultRowDto>(
    `/clinical/profiling/results/${encodeURIComponent(resultId)}/decision`,
    payload,
  );
}
