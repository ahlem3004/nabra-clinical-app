/**
 * Dysarthria classification API client (Phase 2) — decision support with the
 * orthophoniste as final authority. Mirrors the backend DTOs exactly:
 *
 *   GET  /assessments/:id/dysarthria-classification            → state
 *   PUT  /assessments/:id/dysarthria-classification/findings   → batch sign sync
 *   POST /assessments/:id/dysarthria-classification/analyze    → run engine
 *   POST /assessments/:id/dysarthria-classification/decision   → record decision
 *
 * The engine suggestion is a deterministic decision-SUPPORT snapshot — it is
 * never a diagnosis and never contains numeric probabilities (ordinal
 * compatibility only). The clinician decision, once confirmed, is final.
 */

const API_BASE = (import.meta.env?.VITE_API_BASE ?? '/api').replace(/\/$/, '');

export interface Trilingual {
  ar: string;
  fr: string;
  en: string;
}

export type SignStatusValue = 'OBSERVED' | 'ABSENT_AFTER_ASSESSMENT' | 'NOT_EVALUATED' | 'UNKNOWN';

export interface EvidenceItemDto {
  signCode: string;
  domainCode: string;
  status: SignStatusValue;
  rationale: string;
  reference: string;
}

export interface MissingItemDto {
  signCode: string;
  domainCode: string;
  reason: 'not-assessed' | 'next-assessment';
  labels: Trilingual;
}

export interface CandidateDto {
  type: string;
  displayName: Trilingual;
  etiologyGroup: string;
  compatibility: 'STRONG' | 'MODERATE' | 'WEAK' | 'INSUFFICIENT';
  qualifies: boolean;
  counts: {
    corePresent: number;
    supportingPresent: number;
    contraObserved: number;
    assessed: number;
    totalCriteria: number;
    domainsSpanned: number;
  };
  supporting: EvidenceItemDto[];
  contra: EvidenceItemDto[];
  missing: MissingItemDto[];
  explanation?: Trilingual;
  hyperkineticSubtypeHint?: 'dystonia' | 'chorea' | 'both' | null;
}

export type EnginePrimary =
  | { kind: 'SPECIFIC'; type: string }
  | { kind: 'MIXED'; types: string[] }
  | { kind: 'UNDETERMINED' };

export interface ReferenceSignDto {
  signId: string;
  categorie: string;
  nomFr: string;
  nomAr: string | null;
  definitionFr: string | null;
  definitionAr: string | null;
  typeObservation: string;
  referenceId: string | null;
  statutValidation: string;
}

export interface ReferenceTypeDto {
  typeId: string;
  nomFr: string;
  nomAr: string;
  descriptionFr: string | null;
  descriptionAr: string | null;
  deriveDeCombinaisons: boolean;
}

export interface ReferenceCatalogueDto {
  categories: string[];
  categoryCounts: Record<string, number>;
  signs: ReferenceSignDto[];
  types: ReferenceTypeDto[];
  validationSummary: {
    totalCorrespondences: number;
    validatedCorrespondences: number;
    pendingCorrespondences: number;
    totalRules: number;
    validatedRules: number;
    pendingRules: number;
  };
}

export interface EngineSuggestionDto {
  algorithmVersion: string;
  isProvisional?: boolean;
  validationStatus?: 'VALIDATED' | 'PROVISIONAL_PENDING_VALIDATION';
  validationBlocked?: boolean;
  pendingValidationCount?: number;
  primary: EnginePrimary;
  headline: Trilingual;
  candidates: CandidateDto[];
  secondPossibleCandidate?: CandidateDto | null;
  alternativeCandidates?: CandidateDto[];
  primarySupporting: EvidenceItemDto[];
  primaryContra: EvidenceItemDto[];
  missingInformation: MissingItemDto[];
  conflictingFindings: EvidenceItemDto[];
  summary: Trilingual;
  severity: { recorded: string | null; source: 'assessment-protocol' };
  acousticObservations: { code: string; label: string; value: number; unit: string }[];
  disclaimer: Trilingual;
  requiresClinicalReview: true;
}

export interface ClassificationFindingsDto {
  signs: { domainCode: string; signCode: string; status: SignStatusValue; notes: string | null }[];
  severity: string | null;
  acousticObservations: { code: string; label: string; value: number; unit: string }[];
}

export interface ClinicianDecisionDto {
  kind: 'ENGINE_CONFIRMED' | 'SPECIFIC' | 'MIXED' | 'UNDETERMINED' | 'REJECTED';
  engineOutcome?: EnginePrimary;
  subtypes?: string[];
  justification?: string | null;
}

export interface ClassificationRevisionDto {
  id: string;
  revisionNumber: number;
  reason: string;
  reopenedAt: string;
  reopenedByMembershipId: string | null;
  previousClinicianDecision: ClinicianDecisionDto | null;
  previousEngineSuggestion: EngineSuggestionDto | null;
  previousEngineAlgorithmVersion: string | null;
  previousConfirmedByMembershipId: string | null;
  previousConfirmedAt: string | null;
}

export interface ClassificationStateDto {
  assessmentId: string;
  exists: boolean;
  findings: ClassificationFindingsDto | null;
  engineSuggestion: EngineSuggestionDto | null;
  engineAlgorithmVersion: string | null;
  clinicianDecision: ClinicianDecisionDto | null;
  decisionStatus: 'DRAFT' | 'CONFIRMED';
  confirmedByMembershipId: string | null;
  confirmedAt: string | null;
  updatedAt: string | null;
  isStale?: boolean;
  revisions?: ClassificationRevisionDto[];
}

export interface FindingsEntryDto {
  domainCode: string;
  signCode: string;
  status: SignStatusValue;
  notes?: string;
}

export type DecisionKind = 'ENGINE_CONFIRMED' | 'ALTERNATE' | 'UNDETERMINED' | 'REJECTED';

export class ClassificationApiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'ClassificationApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
  });
  if (!response.ok) {
    let detail = '';
    try {
      const body = (await response.json()) as { message?: unknown };
      if (typeof body.message === 'string') detail = `: ${body.message}`;
    } catch {
      // body was not JSON — keep the generic message
    }
    throw new ClassificationApiError(`${response.status}${detail}`, response.status);
  }
  return (await response.json()) as T;
}

export const classificationApi = {
  getReferenceCatalogue: () =>
    request<ReferenceCatalogueDto>('/clinical/reference/catalogue'),

  getState: (assessmentId: string) =>
    request<ClassificationStateDto>(
      `/assessments/${encodeURIComponent(assessmentId)}/dysarthria-classification`,
    ),

  saveFindings: (assessmentId: string, signs: FindingsEntryDto[]) =>
    request<ClassificationStateDto>(
      `/assessments/${encodeURIComponent(assessmentId)}/dysarthria-classification/findings`,
      { method: 'PUT', body: JSON.stringify({ signs }) },
    ),

  analyze: (assessmentId: string) =>
    request<ClassificationStateDto>(
      `/assessments/${encodeURIComponent(assessmentId)}/dysarthria-classification/analyze`,
      { method: 'POST' },
    ),

  recordDecision: (
    assessmentId: string,
    decision: { kind: DecisionKind; subtypes?: string[]; justification?: string },
  ) =>
    request<ClassificationStateDto>(
      `/assessments/${encodeURIComponent(assessmentId)}/dysarthria-classification/decision`,
      { method: 'POST', body: JSON.stringify(decision) },
    ),

  reopen: (assessmentId: string, reason: string) =>
    request<ClassificationStateDto>(
      `/assessments/${encodeURIComponent(assessmentId)}/dysarthria-classification/reopen`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    ),
};
