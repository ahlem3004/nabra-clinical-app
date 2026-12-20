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
  { signId: 'PHO001', categorie: 'PHO', nomFr: 'Voix soufflée continue', nomAr: null },
  { signId: 'PHO003', categorie: 'PHO', nomFr: 'Voix étranglée / forcée', nomAr: null },
  { signId: 'REZ001', categorie: 'REZ', nomFr: 'Hypernasalité', nomAr: null },
  { signId: 'NEU001', categorie: 'NEU', nomFr: 'Faiblesse musculaire', nomAr: null },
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
];

const PENDING_CORRS: EngineCorrespondenceRef[] = [
  {
    signId: 'PHO001',
    typeId: 'D01',
    natureAssociation: 'documentee',
    justification: 'Pending clinical review',
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
  },
];

describe('evaluateUnifiedProfiling — clinical integrity', () => {
  it('never lets PENDING_VALIDATION mappings or rules influence classification', () => {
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
    expect(result.validationBlocked).toBe(true);
    expect(result.pendingValidationCount).toBe(2);
    expect(result.primary).toEqual({ kind: 'UNDETERMINED' });
    expect(result.candidates).toEqual([]);
    expect(result.requiresClinicalReview).toBe(true);
  });

  it('never treats NOT_EVALUATED as ABSENT_AFTER_ASSESSMENT', () => {
    const validatedRules: EngineRuleRef[] = [
      {
        typeId: 'D01',
        signesRequis: ['PHO001', 'REZ001'],
        signesCompatibles: ['RESP001', 'NEU001'],
        signesContradictoires: [],
        statutValidation: 'VALIDATED',
        referenceKey: 'asha-duffy-2020',
      },
    ];
    const findings: EngineFinding[] = [
      { code: 'PHO001', domainCode: 'PHO', status: 'OBSERVED' },
      { code: 'REZ001', domainCode: 'REZ', status: 'OBSERVED' },
      { code: 'RESP001', domainCode: 'RESP', status: 'NOT_EVALUATED' },
      { code: 'NEU001', domainCode: 'NEU', status: 'UNKNOWN' },
    ];
    const result = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: [],
      rules: validatedRules,
      findings,
    });
    const d01 = result.candidates.find((c) => c.type === 'D01');
    expect(d01).toBeDefined();
    // Only PHO001 and REZ001 were actually assessed; NOT_EVALUATED & UNKNOWN stay missing
    expect(d01?.counts.assessed).toBe(2);
    expect(d01?.missing.map((m) => m.signCode)).toEqual(['RESP001', 'NEU001']);
  });

  it('identifies a single validated type (D01) and respects contradictions & D07 derived-only', () => {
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
      // Even if a standalone D07 rule existed, deriveDeCombinaisons=true prevents direct match
      {
        typeId: 'D07',
        signesRequis: ['PHO001'],
        signesCompatibles: [],
        signesContradictoires: [],
        statutValidation: 'VALIDATED',
        referenceKey: 'asha-duffy-2020',
      },
    ];

    // Single type D01
    const r1 = evaluateUnifiedProfiling({
      signs: SAMPLE_SIGNS,
      types: TYPES_7,
      correspondences: [],
      rules: validatedRules,
      findings: [
        { code: 'PHO001', domainCode: 'PHO', status: 'OBSERVED' },
        { code: 'REZ001', domainCode: 'REZ', status: 'OBSERVED' },
        { code: 'RESP001', domainCode: 'RESP', status: 'ABSENT_AFTER_ASSESSMENT' },
        { code: 'NEU001', domainCode: 'NEU', status: 'ABSENT_AFTER_ASSESSMENT' },
      ],
    });
    expect(r1.validationBlocked).toBe(false);
    expect(r1.primary).toEqual({ kind: 'SPECIFIC', type: 'D01' });
    expect(r1.candidates.some((c) => c.type === 'D07')).toBe(false);

    // Both D01 and D02 qualify -> derived MIXED (D01 + D02)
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
    expect(rMixed.primaryContra.length).toBeGreaterThanOrEqual(1);
  });
});
