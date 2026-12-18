/**
 * NABRA — D01–D07 profiling engine (Phase 2.2-D). PURE decision-support
 * computation — no diagnosis, no scores, no thresholds.
 *
 * Approved architecture honored:
 *   - Evidence = the exact confirmed-PRESENT current observations supplied by
 *     the registry service (observation-scoped confirmations; superseded or
 *     unconfirmed observations are NEVER evidence). The engine does not
 *     re-derive eligibility: it receives the evidence list and trusts its
 *     structural shape (status PRESENT + confirmation reference present),
 *     re-verifying structurally.
 *   - Only clinic-activated correspondences are considered (the clinic's
 *     clinical validation act). No activation ⇒ structured BLOCKED output.
 *   - D07 (Dysarthrie mixte) is derived-only: no direct correspondences exist
 *     ⇒ never proposed. No derivation rule is approved or invented.
 *   - Minimum-evidence and category-diversity rules are NOT applied (pending
 *     clinical validation, CV-08/09). Output = transparent matched/missing
 *     sign lists per type. requiresClinicalReview is always true: a proposal
 *     is never a clinical conclusion.
 */

export const PROFILING_ENGINE_VERSION = 'nabra-profiling-2.2-D';

export interface ProfilingEvidenceSign {
  signCode: string;
  /** Registry observation event id the evidence comes from. */
  observationEventId: string;
  /** The effective confirmation event covering EXACTLY that observation. */
  confirmedEventId: string;
  status: 'PRESENT';
  sources: string[];
  documentedAt: string;
  confirmedAt: string;
  confirmedByMembershipId: string;
}

export interface ProfilingActivatedType {
  typeCode: string;
  /** The activated correspondence's sign codes (global definition). */
  correspondenceSignCodes: string[];
  /** The clinic's activation rows covering these correspondences. */
  activationIds: string[];
  activatedAt: string;
}

export interface ProfilingTypeProposal {
  typeCode: string;
  matchedSignCodes: string[];
  missingSignCodes: string[];
  matchedCount: number;
  correspondenceCount: number;
}

export interface ProfilingComputation {
  blockedReason: string | null;
  proposals: ProfilingTypeProposal[];
  evidenceUsed: ProfilingEvidenceSign[];
}

export function isEligibleEvidence(
  evidence: ProfilingEvidenceSign,
): boolean {
  return (
    evidence.status === 'PRESENT' &&
    Boolean(evidence.observationEventId) &&
    Boolean(evidence.confirmedEventId)
  );
}

/**
 * Computes the profiling proposals for one patient from the eligible
 * evidence and the clinic's activated correspondences. Pure, deterministic.
 */
export function computeProfiling(
  evidence: ProfilingEvidenceSign[],
  activatedTypes: ProfilingActivatedType[],
): ProfilingComputation {
  const eligible = evidence.filter(isEligibleEvidence);

  if (activatedTypes.length === 0) {
    return {
      blockedReason:
        'Aucune correspondance cliniquement activée pour cette clinique — la proposition de profilage reste bloquée tant que la validation clinique (D-3) et l’activation par la clinique ne sont pas effectuées.',
      proposals: [],
      evidenceUsed: eligible,
    };
  }

  const evidenceCodes = new Set(eligible.map((e) => e.signCode));
  const proposals: ProfilingTypeProposal[] = [];

  for (const activated of activatedTypes) {
    // D07 is derived-only: it must never receive direct proposals.
    if (activated.typeCode === 'D07') {
      throw new Error('D07 is derived-only and must never be activated for direct proposals');
    }
    const correspondence = [...new Set(activated.correspondenceSignCodes)].sort();
    const matched = correspondence.filter((c) => evidenceCodes.has(c)).sort();
    const missing = correspondence.filter((c) => !evidenceCodes.has(c)).sort();
    proposals.push({
      typeCode: activated.typeCode,
      matchedSignCodes: matched,
      missingSignCodes: missing,
      matchedCount: matched.length,
      correspondenceCount: correspondence.length,
    });
  }

  proposals.sort((a, b) => a.typeCode.localeCompare(b.typeCode));

  return {
    blockedReason: null,
    proposals,
    evidenceUsed: eligible,
  };
}
