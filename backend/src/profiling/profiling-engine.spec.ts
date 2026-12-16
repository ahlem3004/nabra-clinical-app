import { describe, expect, it } from 'vitest';
import { CORRESPONDANCES_SIGNES_TYPES, type CorrespondanceDef } from './clinical-dictionary.js';
import {
  INDETERMINATE_LABEL_FR,
  PROFILING_CONSTANTS,
  profileDysarthria,
  type PatientSignObservation,
  type StatutClinique,
} from './profiling-engine.js';

/**
 * The 12 OFFICIAL profiling scenarios (spec Phase 14 C) plus engine-integrity
 * guarantees. Pure engine tests — no database. The documented correspondences
 * are activated (VALIDATED) per scenario exactly as the responsible
 * orthophoniste would through the activation workflow; with everything
 * PENDING_VALIDATION (out-of-the-box state) the engine proposes NOTHING.
 */

function activate(types: string[]): CorrespondanceDef[] {
  return CORRESPONDANCES_SIGNES_TYPES.map((c) => ({
    ...c,
    statutValidation: types.includes(c.typeId) ? ('VALIDATED' as const) : c.statutValidation,
  }));
}

function signs(...entries: [string, StatutClinique, boolean?][]): PatientSignObservation[] {
  return entries.map(([signId, statutClinique, valide = true]) => ({
    signId,
    statutClinique,
    valide,
    sourcesObservation: [`source:${signId}`],
  }));
}

const PRESENT: StatutClinique = 'PRESENT';

describe('profiling engine — the 12 official scenarios', () => {
  it('T01 — hypernasalité + voix soufflée continue + phrases courtes + faiblesse + fasciculations → compatible D01 proposal with justification', () => {
    const s = profileDysarthria({
      signs: signs(['REZ001', PRESENT], ['PHO001', PRESENT], ['RESP001', PRESENT], ['NEU001', PRESENT], ['NEU004', PRESENT]),
      correspondences: activate(['D01']),
      rules: [],
    });
    expect(s.indeterminate).toBe(false);
    expect(s.proposals).toHaveLength(1);
    expect(s.proposals[0].typeId).toBe('D01');
    expect(s.proposals[0].compatibility).toBe('STRONG');
    expect(s.proposals[0].signesSoutenant).toHaveLength(5);
    expect(s.proposals[0].categoriesSpannues.length).toBeGreaterThanOrEqual(2);
    expect(s.proposals[0].justification.fr).toContain('D01');
    expect(s.proposals[0].justification.fr).toContain('orthophoniste');
    expect(s.requiresClinicalReview).toBe(true);
  });

  it('T02 — débit lent + voix étranglée + hypertonie + réflexes oraux pathologiques → compatible D02 proposal', () => {
    const s = profileDysarthria({
      signs: signs(['PRO001', PRESENT], ['PHO003', PRESENT], ['NEU009', PRESENT], ['NEU011', PRESENT]),
      correspondences: activate(['D02']),
      rules: [],
    });
    expect(s.proposals.map((p) => p.typeId)).toEqual(['D02']);
  });

  it('T03 — accentuation excessive + décompositions irrégulières + voyelles distordues + dysmétrie → compatible D03 proposal', () => {
    const s = profileDysarthria({
      signs: signs(['PRO003', PRESENT], ['ART002', PRESENT], ['ART003', PRESENT], ['NEU012', PRESENT]),
      correspondences: activate(['D03']),
      rules: [],
    });
    expect(s.proposals.map((p) => p.typeId)).toEqual(['D03']);
  });

  it('T04 — monopitch + monoloudness + loudness decay + hypomimie + rigidité → compatible D04 proposal', () => {
    const s = profileDysarthria({
      signs: signs(['PHO006', PRESENT], ['PHO007', PRESENT], ['PHO008', PRESENT], ['NEU014', PRESENT], ['NEU018', PRESENT]),
      correspondences: activate(['D04']),
      rules: [],
    });
    expect(s.proposals.map((p) => p.typeId)).toEqual(['D04']);
  });

  it('T05 — arrêts vocaux + tremblement vocal + mouvements involontaires + myoclonies → compatible D05 proposal', () => {
    const s = profileDysarthria({
      signs: signs(['PHO013', PRESENT], ['PHO012', PRESENT], ['NEU019', PRESENT], ['NEU022', PRESENT]),
      correspondences: activate(['D05']),
      rules: [],
    });
    expect(s.proposals.map((p) => p.typeId)).toEqual(['D05']);
  });

  it('T06 — imprécision articulatoire + débit lent + faiblesse faciale unilatérale + faiblesse linguale unilatérale → compatible D06 proposal', () => {
    const s = profileDysarthria({
      signs: signs(['ART001', PRESENT], ['PRO001', PRESENT], ['NEU025', PRESENT], ['NEU026', PRESENT]),
      correspondences: activate(['D06']),
      rules: [],
    });
    expect(s.proposals.map((p) => p.typeId)).toEqual(['D06']);
    // D06 documents no AMR/SMR condition — the rules preserve that honestly.
    const rule = s.proposals[0];
    expect(rule.conditionsCliniques.amrSmr).toBeNull();
  });

  it('T07 — coherent characteristics from two distinct profiles → possibility of mixed profile examined, both proposed, none forced', () => {
    const s = profileDysarthria({
      // D01-coherent cluster (resonance + phonation + neuromotor) AND
      // D02-coherent cluster (prosody + phonation + neuromotor reflexes).
      signs: signs(['REZ001', PRESENT], ['PHO001', PRESENT], ['NEU001', PRESENT], ['PRO001', PRESENT], ['NEU009', PRESENT]),
      correspondences: activate(['D01', 'D02']),
      rules: [],
    });
    expect(s.proposals.map((p) => p.typeId).sort()).toEqual(['D01', 'D02']);
    expect(s.mixedPossibility).not.toBeNull();
    expect(s.mixedPossibility!.types.sort()).toEqual(['D01', 'D02']);
    expect(s.mixedPossibility!.note.fr).toContain('mixte');
    // The engine NEVER forces a single result: no primary type is picked.
    expect(s.indeterminate).toBe(false);
  });

  it('T08 — insufficient or nonspecific signs → indeterminate with the exact mandated label', () => {
    const s = profileDysarthria({
      // PHO003 is shared by D02, D05 and D06 — a single nonspecific sign.
      signs: signs(['PHO003', PRESENT]),
      correspondences: activate(['D02', 'D05', 'D06']),
      rules: [],
    });
    expect(s.proposals).toHaveLength(0);
    expect(s.indeterminate).toBe(true);
    expect(s.indeterminateLabel).toBe(INDETERMINATE_LABEL_FR);
    expect(s.insuffisants.map((i) => i.typeId).sort()).toEqual(['D02', 'D05', 'D06']);
    for (const ins of s.insuffisants) expect(ins.raison).toContain('isolé');
  });

  it('T09 — a sign NON ÉVALUÉ is never interpreted as absent', () => {
    const s = profileDysarthria({
      signs: signs(['REZ001', 'NON_EVALUATED'], ['PHO001', PRESENT], ['RESP001', PRESENT]),
      correspondences: activate(['D01']),
      rules: [],
    });
    // D01 still qualifies on its validated evidence — the missing sign does
    // not silently become "absent" anywhere in the output.
    expect(s.proposals[0].typeId).toBe('D01');
    expect(s.proposals[0].signesAbsents).toHaveLength(0);
    const missing = s.donneesManquantes.find((d) => d.signId === 'REZ001');
    expect(missing).toBeDefined();
    expect(missing!.typeIds).toContain('D01');
    expect(s.proposals[0].signesSoutenant.some((x) => x.signId === 'REZ001')).toBe(false);
  });

  it('T10 — the same sign observed in two stages keeps ONE clinical sign with both sources', () => {
    const s = profileDysarthria({
      signs: [
        {
          signId: 'REZ001',
          statutClinique: PRESENT,
          valide: true,
          sourcesObservation: ['fiche:etape-4:nasalite', 'fiche:etape-6:consonnes'],
        },
        { signId: 'PHO001', statutClinique: PRESENT, valide: true, sourcesObservation: ['fiche:etape-3'] },
        { signId: 'RESP001', statutClinique: PRESENT, valide: true, sourcesObservation: ['fiche:etape-2'] },
      ],
      correspondences: activate(['D01']),
      rules: [],
    });
    const rez = s.proposals[0].signesSoutenant.filter((x) => x.signId === 'REZ001');
    expect(rez).toHaveLength(1); // ONE sign entry, not two
    expect(rez[0].sourcesObservation).toEqual(['fiche:etape-4:nasalite', 'fiche:etape-6:consonnes']);
  });

  it('T11 — a sign À CONFIRMER is never used as established positive evidence', () => {
    const s = profileDysarthria({
      signs: signs(['REZ001', 'A_CONFIRMER'], ['PHO001', PRESENT], ['RESP001', PRESENT]),
      correspondences: activate(['D01']),
      rules: [],
    });
    expect(s.proposals[0].typeId).toBe('D01');
    // Qualifies on the two validated signs only:
    expect(s.proposals[0].signesSoutenant.map((x) => x.signId).sort()).toEqual(['PHO001', 'RESP001']);
    expect(s.elementsAConfirmer.map((x) => x.signId)).toContain('REZ001');
    // And a lone à-confirmer sign can NEVER drive a proposal:
    const only = profileDysarthria({
      signs: signs(['REZ001', 'A_CONFIRMER']),
      correspondences: activate(['D01']),
      rules: [],
    });
    expect(only.indeterminate).toBe(true);
    expect(only.proposals).toHaveLength(0);
  });

  it('T12 — multiple profiles share a sign; that sign alone never determines a type', () => {
    const s = profileDysarthria({
      signs: signs(['PHO003', PRESENT]),
      correspondences: activate(['D02', 'D05', 'D06']),
      rules: [],
    });
    expect(s.indeterminate).toBe(true);
    for (const ins of s.insuffisants) {
      const shared = ins.signesSoutenant[0];
      expect(shared.sharedWith.length).toBeGreaterThanOrEqual(2); // nonspecificity is explicit
    }
  });
});

describe('profiling engine — integrity guarantees', () => {
  it('out of the box (all correspondences PENDING_VALIDATION) nothing can be proposed — mappings stay inactive until validated', () => {
    const s = profileDysarthria({
      signs: signs(['REZ001', PRESENT], ['PHO001', PRESENT], ['RESP001', PRESENT], ['NEU001', PRESENT], ['NEU004', PRESENT]),
      correspondences: CORRESPONDANCES_SIGNES_TYPES, // all PENDING_VALIDATION
      rules: [],
    });
    expect(s.indeterminate).toBe(true);
    expect(s.proposals).toHaveLength(0);
  });

  it('unvalidated PRESENT observations are not positive evidence', () => {
    const s = profileDysarthria({
      signs: signs(['REZ001', PRESENT, false], ['PHO001', PRESENT, false]),
      correspondences: activate(['D01']),
      rules: [],
    });
    expect(s.indeterminate).toBe(true);
    expect(s.donneesManquantes.some((d) => d.signId === 'REZ001')).toBe(true);
  });

  it('explicitly ABSENT documented signs are reported, never dropped', () => {
    const s = profileDysarthria({
      signs: signs(['REZ001', PRESENT], ['PHO001', PRESENT], ['RESP001', PRESENT], ['NEU001', 'ABSENT']),
      correspondences: activate(['D01']),
      rules: [],
    });
    expect(s.proposals[0].typeId).toBe('D01');
    expect(s.proposals[0].signesAbsents.map((x) => x.signId)).toContain('NEU001');
    // A documented contra-observation downgrades the proposal honestly:
    expect(s.proposals[0].compatibility).toBe('MODERATE');
  });

  it('unknown sign ids cannot match rules (dictionary is the single vocabulary)', () => {
    const s = profileDysarthria({
      signs: signs(['FAKE999', PRESENT], ['REZ001', PRESENT], ['PHO001', PRESENT]),
      correspondences: activate(['D01']),
      rules: [],
    });
    expect(s.proposals[0].typeId).toBe('D01');
    expect(s.signesHorsCorrespondances.map((x) => x.signId)).not.toContain('FAKE999');
  });

  it('D07 is never proposed by the engine — it is derived only through the mixed possibility', () => {
    const s = profileDysarthria({
      signs: signs(['REZ001', PRESENT], ['PHO001', PRESENT], ['NEU001', PRESENT], ['PRO001', PRESENT], ['NEU009', PRESENT]),
      correspondences: activate(['D01', 'D02', 'D07']),
      rules: [],
    });
    expect(s.proposals.map((p) => p.typeId)).not.toContain('D07');
  });

  it('AMR/SMR context is passed through as context and never gates a proposal', () => {
    const s = profileDysarthria({
      signs: signs(['PRO001', PRESENT], ['PHO003', PRESENT], ['NEU009', PRESENT], ['NEU011', PRESENT]),
      correspondences: activate(['D02']),
      rules: [],
      amrSmr: {
        amr: { vitesse: 'lente', regularite: 'reguliere', precision: 'imprecise', amplitude: 'normale' },
        smr: null,
      },
    });
    expect(s.proposals[0].typeId).toBe('D02');
    expect(s.amrSmrContext?.amr?.vitesse).toBe('lente');
  });

  it('documented coherence constants are explicit and stable', () => {
    expect(PROFILING_CONSTANTS.MIN_SUPPORTING_SIGNS).toBe(2);
    expect(PROFILING_CONSTANTS.MIN_SPANNED_CATEGORIES).toBe(2);
  });
});
