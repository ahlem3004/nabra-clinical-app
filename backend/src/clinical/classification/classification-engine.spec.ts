import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATION_ALGORITHM_VERSION,
  evaluateUnifiedProfiling,
  type EngineCorrespondenceRef,
  type EngineFinding,
  type EngineRuleRef,
  type EngineSignRef,
  type EngineTypeRef,
} from './classification-engine.js';

const TYPES_7: EngineTypeRef[] = [
  { typeId: 'D01', nomFr: 'Dysarthrie flasque', nomAr: 'الديسارثريا الرخوة', deriveDeCombinaisons: false },
  { typeId: 'D02', nomFr: 'Dysarthrie spastique', nomAr: 'الديسارثريا التشنجية', deriveDeCombinaisons: false },
  { typeId: 'D03', nomFr: 'Dysarthrie ataxique', nomAr: 'الديسارثريا الترنحية', deriveDeCombinaisons: false },
  { typeId: 'D04', nomFr: 'Dysarthrie hypokinétique', nomAr: 'الديسارثريا ناقصة الحركة', deriveDeCombinaisons: false },
  { typeId: 'D05', nomFr: 'Dysarthrie hyperkinétique', nomAr: 'الديسارثريا مفرطة الحركة', deriveDeCombinaisons: false },
  { typeId: 'D06', nomFr: 'Dysarthrie unilatérale du motoneurone supérieur', nomAr: 'ديسارثريا العصبون الحركي العلوي أحادية الجانب', deriveDeCombinaisons: false },
  { typeId: 'D07', nomFr: 'Dysarthrie mixte', nomAr: 'الديسارثريا المختلطة', deriveDeCombinaisons: true },
];

const SAMPLE_SIGNS: EngineSignRef[] = [
  { signId: 'RESP001', categorie: 'RESP', nomFr: 'Phrases courtes', nomAr: null },
  { signId: 'RESP005', categorie: 'RESP', nomFr: 'Inspiration brusque et forcée', nomAr: null },
  { signId: 'PHO001', categorie: 'PHO', nomFr: 'Voix soufflée continue', nomAr: null },
  { signId: 'PHO003', categorie: 'PHO', nomFr: 'Voix étranglée / forcée', nomAr: null },
  { signId: 'PHO010', categorie: 'PHO', nomFr: 'Variations excessives de l’intensité vocale', nomAr: null },
  { signId: 'PHO013', categorie: 'PHO', nomFr: 'Arrêts vocaux', nomAr: null },
  { signId: 'REZ001', categorie: 'REZ', nomFr: 'Hypernasalité', nomAr: null },
  { signId: 'NEU001', categorie: 'NEU', nomFr: 'Faiblesse musculaire', nomAr: null },
  { signId: 'NEU019', categorie: 'NEU', nomFr: 'Mouvements involontaires', nomAr: null },
  { signId: 'NEU020', categorie: 'NEU', nomFr: 'Déviation soutenue de la tête', nomAr: null },
  { signId: 'NEU025', categorie: 'NEU', nomFr: 'Faiblesse unilatérale de la partie inférieure du visage', nomAr: null },
  { signId: 'PRO001', categorie: 'PRO', nomFr: 'Débit lent', nomAr: null },
  { signId: 'ART001', categorie: 'ART', nomFr: 'Imprécision articulatoire', nomAr: null },
];

const PENDING_RULES: EngineRuleRef[] = [
  {
    typeId: 'D01',
    signesRequis: [],
    signesCompatibles: ['RESP001', 'PHO001', 'REZ001', 'NEU001'],
    signesContradictoires: [],
    statutValidation: 'PENDING_VALIDATION',
    referenceKey: 'asha-duffy-2020',
  },
  {
    typeId: 'D05',
    signesRequis: [],
    signesCompatibles: ['PHO003', 'PHO010', 'PHO013', 'RESP005', 'NEU019', 'NEU020'],
    signesContradictoires: [],
    statutValidation: 'PENDING_VALIDATION',
    referenceKey: 'asha-duffy-2020',
  },
  {
    typeId: 'D06',
    signesRequis: [],
    signesCompatibles: ['PRO001', 'ART001', 'NEU025'],
    signesContradictoires: [],
    statutValidation: 'PENDING_VALIDATION',
    referenceKey: 'asha-duffy-2020',
  },
];

const PENDING_CORRS: EngineCorrespondenceRef[] = [
  {
    signId: 'PHO001',
    typeId: 'D01',
    natureAssociation: 'documentee',
    justification: null,
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
  },
];

describe('evaluateUnifiedProfiling — provisional & validated clinical integrity', () => {
  it('computes a transparent PROVISIONAL profile when documented rules are PENDING_VALIDATION (never claiming validated)', () => {
    const findings: EngineFinding[] = [
      { code: 'RESP001', domainCode: 'RESP', status: 'OBSERVED' },
      { code: 'PHO001', domainCode: 'PHO', status: 'OBSERVED' },
      { code: 'REZ001', domainCode: 'REZ', status: 'OBSERVED' },
      { code: 'NEU001', domainCode: 'NEU', status: 'OBSERVED' },
    ];
    const result = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: PENDING_CORRS,
      rules: PENDING_RULES,
      findings,
    });
    expect(result.algorithmVersion).toBe(CLASSIFICATION_ALGORITHM_VERSION);
    expect(result.isProvisional).toBe(true);
    expect(result.validationStatus).toBe('PROVISIONAL_PENDING_VALIDATION');
    expect(result.primary).toEqual({ kind: 'SPECIFIC', type: 'D01' });
    expect(result.primarySupporting.length).toBe(4);
    expect(result.requiresClinicalReview).toBe(true);
  });

  it('never classifies from a single nonspecific sign (returns UNDETERMINED)', () => {
    const result = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: PENDING_CORRS,
      rules: PENDING_RULES,
      findings: [{ code: 'PHO001', domainCode: 'PHO', status: 'OBSERVED' }],
    });
    expect(result.primary).toEqual({ kind: 'UNDETERMINED' });
    expect(result.missingInformation.length).toBeGreaterThan(0);
  });

  it('preserves D05 dystonia vs chorea distinction and D06 UUMN taxonomic note', () => {
    const choreaRes = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: [],
      rules: PENDING_RULES,
      findings: [
        { code: 'PHO010', domainCode: 'PHO', status: 'OBSERVED' },
        { code: 'NEU019', domainCode: 'NEU', status: 'OBSERVED' },
        { code: 'RESP005', domainCode: 'RESP', status: 'OBSERVED' },
      ],
    });
    expect(choreaRes.primary).toEqual({ kind: 'SPECIFIC', type: 'D05' });
    const d05 = choreaRes.candidates.find((c) => c.type === 'D05');
    expect(d05?.hyperkineticSubtypeHint).toBe('chorea');

    const uumnRes = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: [],
      rules: PENDING_RULES,
      findings: [
        { code: 'PRO001', domainCode: 'PRO', status: 'OBSERVED' },
        { code: 'ART001', domainCode: 'ART', status: 'OBSERVED' },
        { code: 'NEU025', domainCode: 'NEU', status: 'OBSERVED' },
      ],
    });
    expect(uumnRes.primary).toEqual({ kind: 'SPECIFIC', type: 'D06' });
    expect(uumnRes.summary.fr).toContain('D06');
  });

  it('never treats NOT_EVALUATED as ABSENT_AFTER_ASSESSMENT and ignores REJECTED rules', () => {
    const rulesWithRejected: EngineRuleRef[] = [
      {
        typeId: 'D01',
        signesRequis: ['PHO001', 'REZ001'],
        signesCompatibles: ['RESP001', 'NEU001'],
        signesContradictoires: [],
        statutValidation: 'VALIDATED',
        referenceKey: 'asha-duffy-2020',
      },
      {
        typeId: 'D06',
        signesRequis: [],
        signesCompatibles: ['PRO001', 'ART001', 'NEU025'],
        signesContradictoires: [],
        statutValidation: 'REJECTED',
        referenceKey: 'asha-duffy-2020',
      },
    ];
    const findings: EngineFinding[] = [
      { code: 'PHO001', domainCode: 'PHO', status: 'OBSERVED' },
      { code: 'REZ001', domainCode: 'REZ', status: 'OBSERVED' },
      { code: 'RESP001', domainCode: 'RESP', status: 'NOT_EVALUATED' },
      { code: 'NEU001', domainCode: 'NEU', status: 'UNKNOWN' },
      { code: 'PRO001', domainCode: 'PRO', status: 'OBSERVED' },
      { code: 'ART001', domainCode: 'ART', status: 'OBSERVED' },
    ];
    const result = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: [],
      rules: rulesWithRejected,
      findings,
    });
    expect(result.isProvisional).toBe(false);
    expect(result.validationStatus).toBe('VALIDATED');
    expect(result.candidates.some((c) => c.type === 'D06')).toBe(false);
    const d01 = result.candidates.find((c) => c.type === 'D01');
    expect(d01?.counts.assessed).toBe(2);
    expect(d01?.missing.map((m) => m.signCode)).toEqual(['RESP001', 'NEU001']);
  });

  it('derives D07 Mixte ONLY when 2+ distinct non-derived profiles qualify', () => {
    const validatedRules: EngineRuleRef[] = [
      {
        typeId: 'D01',
        signesRequis: ['PHO001', 'REZ001'],
        signesCompatibles: ['RESP001', 'NEU001'],
        signesContradictoires: ['PHO003'],
        statutValidation: 'VALIDATED',
        referenceKey: 'asha-duffy-2020',
      },
      {
        typeId: 'D02',
        signesRequis: ['PHO003', 'PRO001'],
        signesCompatibles: ['ART001'],
        signesContradictoires: [],
        statutValidation: 'VALIDATED',
        referenceKey: 'asha-duffy-2020',
      },
      {
        typeId: 'D07',
        signesRequis: ['PHO001'],
        signesCompatibles: [],
        signesContradictoires: [],
        statutValidation: 'VALIDATED',
        referenceKey: 'asha-duffy-2020',
      },
    ];

    const rMixed = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: [],
      rules: validatedRules,
      findings: [
        { code: 'PHO001', domainCode: 'PHO', status: 'OBSERVED' },
        { code: 'REZ001', domainCode: 'REZ', status: 'OBSERVED' },
        { code: 'PHO003', domainCode: 'PHO', status: 'OBSERVED' },
        { code: 'PRO001', domainCode: 'PRO', status: 'OBSERVED' },
      ],
    });
    expect(rMixed.primary).toEqual({ kind: 'MIXED', types: ['D01', 'D02'] });
    expect(rMixed.candidates.some((c) => c.type === 'D07')).toBe(false);
    expect(rMixed.primaryContra.length).toBeGreaterThanOrEqual(1);
  });

  it('surfaces a SECOND POSSIBLE TYPE with its own supporting signs when primary is stronger than secondary', () => {
    const result = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: PENDING_CORRS,
      rules: PENDING_RULES,
      findings: [
        { code: 'RESP001', domainCode: 'RESP', status: 'OBSERVED' },
        { code: 'PHO001', domainCode: 'PHO', status: 'OBSERVED' },
        { code: 'REZ001', domainCode: 'REZ', status: 'OBSERVED' },
        { code: 'NEU001', domainCode: 'NEU', status: 'OBSERVED' },
        // Secondary partial support for D06 (2 signs, weaker than D01's 4 signs)
        { code: 'PRO001', domainCode: 'PRO', status: 'OBSERVED' },
        { code: 'ART001', domainCode: 'ART', status: 'OBSERVED' },
      ],
    });
    expect(result.primary).toEqual({ kind: 'SPECIFIC', type: 'D01' });
    expect(result.secondPossibleCandidate?.type).toBe('D06');
    expect(result.secondPossibleCandidate?.supporting.map((s) => s.signCode)).toEqual(
      expect.arrayContaining(['PRO001', 'ART001']),
    );
  });
});
