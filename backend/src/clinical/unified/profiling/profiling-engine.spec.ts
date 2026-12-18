/**
 * Phase 2.2-D — pure profiling engine tests.
 *
 * These tests encode the approved decision-support semantics ONLY:
 *  - evidence = confirmed-PRESENT current observations (exact observation +
 *    effective confirmation reference, structurally re-verified);
 *  - only clinic-activated correspondences are considered; no activation ⇒
 *    structured BLOCKED output, never a proposal;
 *  - D07 is derived-only and must never receive a direct proposal;
 *  - no scores, no thresholds, no minimum-evidence/category-diversity rules
 *    (CV-08/09 pending clinical validation); output = transparent
 *    matched/missing lists; proposal ≠ diagnosis (requiresClinicalReview
 *    stays true — asserted at the service level in e2e).
 */
import { describe, expect, it } from 'vitest';
import {
  computeProfiling,
  isEligibleEvidence,
  type ProfilingActivatedType,
  type ProfilingEvidenceSign,
} from './profiling-engine.js';

function evidence(over: Partial<ProfilingEvidenceSign> = {}): ProfilingEvidenceSign {
  return {
    signCode: 'PHO006',
    observationEventId: '11111111-1111-4111-8111-111111111111',
    confirmedEventId: '22222222-2222-4222-8222-222222222222',
    status: 'PRESENT',
    sources: ['clinical-examination'],
    documentedAt: '2026-12-18T10:00:00.000Z',
    confirmedAt: '2026-12-18T11:00:00.000Z',
    confirmedByMembershipId: '33333333-3333-4333-8333-333333333333',
    ...over,
  };
}

function activatedType(over: Partial<ProfilingActivatedType> = {}): ProfilingActivatedType {
  return {
    typeCode: 'D01',
    correspondenceSignCodes: ['PHO006', 'PHO007', 'RESP001'],
    activationIds: ['44444444-4444-4444-8444-444444444444'],
    activatedAt: '2026-12-18T09:00:00.000Z',
    ...over,
  };
}

describe('evidence eligibility (structural re-verification)', () => {
  it('accepts a confirmed-PRESENT observation reference', () => {
    expect(isEligibleEvidence(evidence())).toBe(true);
  });

  it('rejects non-PRESENT statuses (never fabricated to PRESENT)', () => {
    expect(isEligibleEvidence(evidence({ status: 'NOT_EVALUATED' }))).toBe(false);
  });

  it('rejects evidence without an exact observation or without its confirmation', () => {
    expect(isEligibleEvidence(evidence({ observationEventId: '' }))).toBe(false);
    expect(isEligibleEvidence(evidence({ confirmedEventId: '' }))).toBe(false);
  });
});

describe('computeProfiling', () => {
  it('returns a structured BLOCKED state with NO proposals when no correspondences are activated', () => {
    const result = computeProfiling([evidence()], []);
    expect(result.blockedReason).toBeTruthy();
    expect(result.proposals).toEqual([]);
    // evidence is still reported transparently (it was collected, not used)
    expect(result.evidenceUsed.map((e) => e.signCode)).toEqual(['PHO006']);
  });

  it('computes transparent matched/missing lists per activated type — no scores, no thresholds', () => {
    const result = computeProfiling(
      [evidence({ signCode: 'PHO006' }), evidence({ signCode: 'RESP001', observationEventId: '55555555-5555-4555-8555-555555555555' })],
      [activatedType()],
    );
    expect(result.blockedReason).toBeNull();
    expect(result.proposals).toHaveLength(1);
    const proposal = result.proposals[0];
    expect(proposal.typeCode).toBe('D01');
    expect(proposal.matchedSignCodes).toEqual(['PHO006', 'RESP001']);
    expect(proposal.missingSignCodes).toEqual(['PHO007']);
    expect(proposal.matchedCount).toBe(2);
    expect(proposal.correspondenceCount).toBe(3);
  });

  it('deduplicates correspondence sign codes deterministically', () => {
    const result = computeProfiling([], [
      activatedType({ correspondenceSignCodes: ['PHO006', 'PHO006', 'RESP001'] }),
    ]);
    // The duplicate disappears from the accounting: 2 distinct signs, both
    // missing (no evidence), so matched(0) + missing(2) = 2.
    expect(result.proposals[0].correspondenceCount).toBe(2);
    expect(result.proposals[0].matchedSignCodes).toEqual([]);
    expect(result.proposals[0].missingSignCodes).toEqual(['PHO006', 'RESP001']);
  });

  it('uses only structurally eligible evidence and never inherits confirmation', () => {
    const result = computeProfiling(
      [
        evidence({ signCode: 'PHO006' }),
        // unconfirmed observation (no confirmation reference) — never evidence
        evidence({ signCode: 'PHO008', confirmedEventId: '' }),
        // confirmed but explicitly NOT present — never evidence
        evidence({ signCode: 'RESP002', status: 'NOT_EVALUATED' }),
      ],
      [activatedType({ correspondenceSignCodes: ['PHO006', 'PHO008', 'RESP002'] })],
    );
    expect(result.proposals[0].matchedSignCodes).toEqual(['PHO006']);
    expect(result.proposals[0].missingSignCodes).toEqual(['PHO008', 'RESP002']);
    expect(result.evidenceUsed.map((e) => e.signCode)).toEqual(['PHO006']);
  });

  it('refuses to propose D07 directly (derived-only; no derivation rule approved or invented)', () => {
    expect(() =>
      computeProfiling([evidence()], [activatedType({ typeCode: 'D07' })]),
    ).toThrow(/derived-only/);
  });

  it('sorts proposals by type code deterministically', () => {
    const result = computeProfiling([], [
      activatedType({ typeCode: 'D03' }),
      activatedType({ typeCode: 'D01', correspondenceSignCodes: ['PHO006'] }),
    ]);
    expect(result.proposals.map((p) => p.typeCode)).toEqual(['D01', 'D03']);
  });
});
