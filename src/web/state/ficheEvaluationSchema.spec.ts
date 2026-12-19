import { describe, expect, it } from 'vitest';
import {
  COORDINATION_RESPONSE_OPTIONS,
  FICHE_QUESTION_IDS,
  ORAL_MOTOR_CRITERIA,
  ORAL_MOTOR_EXERCISES,
  ORAL_MOTOR_SEQUENCES,
  PHONATION_INTENSITY_OPTIONS,
  PHONATION_PITCH_OPTIONS,
  PHONATION_QUALITY_OPTIONS,
  RESPIRATION_COORDINATION_QUESTIONS,
  RESPIRATION_REST_OPTIONS,
  RESONANCE_EMISSION_OPTIONS,
  RESONANCE_NASALITY_OPTIONS,
  ficheQuestionIdsForModule,
  hasFicheEntriesForModule,
  parseMultiSelection,
  toggleMultiSelection,
  validatePhonationDuration,
} from './ficheEvaluationSchema';

describe('ficheEvaluationSchema (pages 3–8)', () => {
  it('keeps every questionId unique and <= 64 chars (Prisma VARCHAR(64))', () => {
    const ids = [
      ...ficheQuestionIdsForModule('respiration'),
      ...ficheQuestionIdsForModule('phonation'),
      ...ficheQuestionIdsForModule('resonance'),
      ...ficheQuestionIdsForModule('oral-motor'),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.length).toBeGreaterThan(0);
      expect(id.length).toBeLessThanOrEqual(64);
    }
  });

  it('matches exact option counts from pages 3–8 specification', () => {
    expect(RESPIRATION_REST_OPTIONS).toHaveLength(6);
    expect(RESPIRATION_COORDINATION_QUESTIONS).toHaveLength(4);
    expect(COORDINATION_RESPONSE_OPTIONS.map((o) => o.code)).toEqual(['yes', 'no', 'not_evaluated']);

    expect(PHONATION_QUALITY_OPTIONS).toHaveLength(8);
    expect(PHONATION_INTENSITY_OPTIONS).toHaveLength(6);
    expect(PHONATION_PITCH_OPTIONS).toHaveLength(6);

    expect(RESONANCE_NASALITY_OPTIONS).toHaveLength(5);
    expect(RESONANCE_EMISSION_OPTIONS).toHaveLength(3);

    expect(ORAL_MOTOR_EXERCISES).toHaveLength(13);
    expect(ORAL_MOTOR_SEQUENCES).toHaveLength(6);
    expect(ORAL_MOTOR_CRITERIA.map((o) => o.code)).toEqual([
      'correct',
      'incorrect',
      'initiation_difficulty',
      'slowness',
      'hesitation',
    ]);
  });

  it('supports multiple-choice toggle, canonical ordering, and clearing to empty string', () => {
    let raw = '';
    raw = toggleMultiSelection(raw, 'nasal', RESPIRATION_REST_OPTIONS);
    expect(parseMultiSelection(raw, RESPIRATION_REST_OPTIONS)).toEqual(['nasal']);

    raw = toggleMultiSelection(raw, 'regular', RESPIRATION_REST_OPTIONS);
    expect(parseMultiSelection(raw, RESPIRATION_REST_OPTIONS)).toEqual(['regular', 'nasal']);

    // Unknown code ignored
    raw = toggleMultiSelection(raw, 'unknown_code', RESPIRATION_REST_OPTIONS);
    expect(parseMultiSelection(raw, RESPIRATION_REST_OPTIONS)).toEqual(['regular', 'nasal']);

    // Remove first, keep second
    raw = toggleMultiSelection(raw, 'regular', RESPIRATION_REST_OPTIONS);
    expect(parseMultiSelection(raw, RESPIRATION_REST_OPTIONS)).toEqual(['nasal']);

    // Remove last -> "" so backend stores clear (NOT_EVALUATED + null)
    raw = toggleMultiSelection(raw, 'nasal', RESPIRATION_REST_OPTIONS);
    expect(raw).toBe('');
    expect(parseMultiSelection(raw, RESPIRATION_REST_OPTIONS)).toEqual([]);
  });

  it('validates positive decimal phonation duration safely', () => {
    expect(validatePhonationDuration('')).toEqual({ valid: true, normalized: '' });
    expect(validatePhonationDuration('   ')).toEqual({ valid: true, normalized: '' });
    expect(validatePhonationDuration('12')).toEqual({ valid: true, normalized: '12' });
    expect(validatePhonationDuration('8.5')).toEqual({ valid: true, normalized: '8.5' });
    expect(validatePhonationDuration('10,25')).toEqual({ valid: true, normalized: '10.25' });

    expect(validatePhonationDuration('0').valid).toBe(false);
    expect(validatePhonationDuration('0.0').valid).toBe(false);
    expect(validatePhonationDuration('-3.5').valid).toBe(false);
    expect(validatePhonationDuration('abc').valid).toBe(false);
    expect(validatePhonationDuration('12.3.4').valid).toBe(false);
  });

  it('detects saved entries per module for completion check', () => {
    const empty: Record<string, string> = {};
    expect(hasFicheEntriesForModule('respiration', 'asm-1', empty)).toBe(false);

    const saved = {
      [`asm-1:${FICHE_QUESTION_IDS.respirationCp1}`]: 'yes',
      [`asm-1:${FICHE_QUESTION_IDS.phonationDurationSec}`]: '11.4',
      [`asm-1:${FICHE_QUESTION_IDS.resonanceNasality}`]: 'normal',
      'asm-1:fiche:om:seq:3': 'slowness',
    };
    expect(hasFicheEntriesForModule('respiration', 'asm-1', saved)).toBe(true);
    expect(hasFicheEntriesForModule('phonation', 'asm-1', saved)).toBe(true);
    expect(hasFicheEntriesForModule('resonance', 'asm-1', saved)).toBe(true);
    expect(hasFicheEntriesForModule('oral-motor', 'asm-1', saved)).toBe(true);
    expect(hasFicheEntriesForModule('respiration', 'asm-2', saved)).toBe(false);
  });
});
