import { describe, expect, it } from 'vitest';
import {
  ANALYZE_BUTTON_LABEL_FR,
  buildDecisionPayload,
  countValidatedPositiveEvidence,
  groupCorrespondencesByType,
  groupSignsByCategory,
  isValidatedPositiveEvidence,
  parseSourcesInput,
  resultUndecided,
  signCanBeConfirmed,
  sortProposalsForDisplay,
  statutProfilLabel,
  typeFinalIsValid,
} from './v2Profiling';
import type { CorrespondenceDto, DictionaryResponse, PatientSigneDto, ProfilingProposalDto } from '../services/profilingApi';

const CATEGORIES = [
  { code: 'REZ', fr: 'Résonance', ar: 'الرنين', typeObservation: 'perceptuel' },
  { code: 'PHO', fr: 'Phonation', ar: 'التصويت', typeObservation: 'perceptuel' },
];

const SIGNS: DictionaryResponse['signs'] = [
  { signId: 'REZ001', categorie: 'REZ', nomFr: 'Hypernasalité', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO001', categorie: 'PHO', nomFr: 'Voix soufflée continue', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO003', categorie: 'PHO', nomFr: 'Voix étranglée / forcée', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', statutValidation: 'PENDING_VALIDATION', actif: true },
];

function signe(partial: Partial<PatientSigneDto>): PatientSigneDto {
  return {
    id: 'row',
    clinicId: 'c',
    patientId: 'p',
    signId: 'REZ001',
    statutClinique: 'PRESENT',
    localisation: null,
    lateralite: null,
    temporalite: null,
    contexte: null,
    sourcesObservation: [],
    commentaire: null,
    dateObservation: '',
    valideParMembershipId: null,
    valideAt: null,
    updatedAt: '',
    ...partial,
  };
}

function corr(partial: Partial<CorrespondenceDto>): CorrespondenceDto {
  return {
    id: 'corr',
    signId: 'REZ001',
    typeId: 'D01',
    natureAssociation: 'documentee',
    justification: null,
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    version: 1,
    valideAt: null,
    nomFr: 'Hypernasalité',
    nomAr: null,
    categorie: 'REZ',
    typeNomFr: 'Dysarthrie flasque',
    typeNomAr: 'الديسارثريا الرخوة',
    ...partial,
  };
}

describe('v2Profiling — sign registry logic', () => {
  it('groups dictionary signs by category in category order', () => {
    const groups = groupSignsByCategory({ signs: SIGNS, categories: CATEGORIES });
    expect(groups.map((g) => g.code)).toEqual(['REZ', 'PHO']);
    expect(groups[0].signs.map((s) => s.signId)).toEqual(['REZ001']);
    expect(groups[1].signs.map((s) => s.signId)).toEqual(['PHO001', 'PHO003']);
  });

  it('only validated PRESENT rows are positive evidence; PRESENT/ABSENT are confirmable', () => {
    expect(isValidatedPositiveEvidence(signe({ statutClinique: 'PRESENT', valideAt: 'now' }))).toBe(true);
    expect(isValidatedPositiveEvidence(signe({ statutClinique: 'PRESENT', valideAt: null }))).toBe(false);
    expect(isValidatedPositiveEvidence(signe({ statutClinique: 'A_CONFIRMER', valideAt: 'now' }))).toBe(false);
    expect(countValidatedPositiveEvidence([signe({ valideAt: 'now' }), signe({ signId: 'PHO001', statutClinique: 'ABSENT', valideAt: 'now' })])).toBe(1);
    expect(signCanBeConfirmed(signe({ statutClinique: 'PRESENT' }))).toBe(true);
    expect(signCanBeConfirmed(signe({ statutClinique: 'ABSENT' }))).toBe(true);
    expect(signCanBeConfirmed(signe({ statutClinique: 'A_CONFIRMER' }))).toBe(false);
    expect(signCanBeConfirmed(signe({ statutClinique: 'NON_EVALUATED' }))).toBe(false);
  });

  it('parses the observation-sources input (trim, dedupe, bound)', () => {
    expect(parseSourcesInput('fiche:etape-4, fiche:etape-6؛fiche:etape-4\n DSP')).toEqual([
      'fiche:etape-4',
      'fiche:etape-6',
      'DSP',
    ]);
    expect(parseSourcesInput('')).toEqual([]);
  });
});

describe('v2Profiling — activation workflow grouping', () => {
  it('groups correspondences by type preserving order', () => {
    const groups = groupCorrespondencesByType([
      corr({ typeId: 'D01' }),
      corr({ id: 'c2', signId: 'PHO001', typeId: 'D01' }),
      corr({ id: 'c3', signId: 'PRO001', typeId: 'D02', typeNomFr: 'Dysarthrie spastique' }),
    ]);
    expect(groups.map((g) => g.typeId)).toEqual(['D01', 'D02']);
    expect(groups[0].rows).toHaveLength(2);
    expect(groups[1].typeNomFr).toBe('Dysarthrie spastique');
  });
});

describe('v2Profiling — human decision building', () => {
  const types: DictionaryResponse['types'] = [
    { typeId: 'D01', nomFr: 'Dysarthrie flasque', nomAr: 'الديسارثريا الرخوة', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: false, actif: true },
    { typeId: 'D07', nomFr: 'Dysarthrie mixte', nomAr: 'الديسارثريا المختلطة', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: true, actif: true },
  ];

  it('requires an explicit final type for VALIDATE/MODIFY', () => {
    expect(buildDecisionPayload('VALIDATE', null, '')).toMatchObject({ ok: false });
    expect(buildDecisionPayload('MODIFY', 'D01', 'تعديل بعد المراجعة')).toEqual({
      ok: true,
      payload: { action: 'MODIFY', typeFinal: 'D01', commentaire: 'تعديل بعد المراجعة' },
    });
    expect(buildDecisionPayload('VALIDATE', 'D01', '')).toEqual({
      ok: true,
      payload: { action: 'VALIDATE', typeFinal: 'D01' },
    });
  });

  it('REFUSE never carries a final type', () => {
    const built = buildDecisionPayload('REFUSE', 'D01', '');
    expect(built).toEqual({ ok: true, payload: { action: 'REFUSE' } });
  });

  it('typeFinal must be an active dictionary type', () => {
    expect(typeFinalIsValid('D01', types)).toBe(true);
    expect(typeFinalIsValid('D07', types)).toBe(true);
    expect(typeFinalIsValid('D99', types)).toBe(false);
    expect(typeFinalIsValid(null, types)).toBe(false);
  });
});

describe('v2Profiling — display helpers', () => {
  function proposal(typeId: string, compatibility: 'STRONG' | 'MODERATE'): ProfilingProposalDto {
    return {
      typeId,
      nomFr: `Type ${typeId}`,
      nomAr: '',
      compatibility,
      signesSoutenant: [],
      categoriesSpannues: [],
      signesAbsents: [],
      signesNonEvalues: [],
      conditionsCliniques: { amrSmr: null, note: '' },
      referenceKey: 'asha-duffy-2020',
      ruleVersion: 1,
      justification: { ar: '', fr: '', en: '' },
    };
  }

  it('sorts proposals STRONG-first, then by type id', () => {
    const sorted = sortProposalsForDisplay([proposal('D03', 'MODERATE'), proposal('D01', 'MODERATE'), proposal('D02', 'STRONG')]);
    expect(sorted.map((p) => p.typeId)).toEqual(['D02', 'D01', 'D03']);
  });

  it('result status labels and undecided state', () => {
    expect(statutProfilLabel('PROPOSE')).toBe('مقترح');
    expect(statutProfilLabel('VALIDE')).toBe('مُعتمد من المختص');
    expect(resultUndecided('PROPOSE')).toBe(true);
    expect(resultUndecided('INDETERMINE')).toBe(true);
    expect(resultUndecided('VALIDE')).toBe(false);
    expect(resultUndecided('REFUSE')).toBe(false);
  });

  it('keeps the exact mandated analyze button label verbatim', () => {
    expect(ANALYZE_BUTTON_LABEL_FR).toBe('Analyser les signes et proposer un profil');
  });
});
