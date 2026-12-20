import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUTOMATIC_SPEECH_CRITERIA,
  AUTOMATIC_SPEECH_EXERCISES,
  CONSONANT_GROUPS,
  DDK_AMR_SEQUENCES,
  DDK_SMR_SEQUENCES,
  INTELLIGIBILITY_QUESTIONS,
  NONWORD_GROUPS,
  PRESENCE_BINARY_OPTIONS,
  PRESENCE_TRI_OPTIONS,
  PROSODY_CRITERIA,
  SPONTANEOUS_INDICATORS,
  SPONTANEOUS_PICTURES,
  SPONTANEOUS_PICTURE_SLOTS,
  SYLLABLE_STIMULI,
  SYLLABLE_STIMULI_RAW,
  VOWEL_ITEMS,
  YES_NO_NOT_EVAL_OPTIONS,
  fichePart2QuestionIdsForModule,
  hasFichePart2EntriesForModule,
  parseNonwordResponse,
  parseStimulusEvaluation,
  serializeNonwordResponse,
  serializeStimulusEvaluation,
  validateNonNegativeDecimal,
} from './ficheEvaluationPart2Schema';
import { responseStateFor } from './clinicalMappings';

describe('ficheEvaluationPart2Schema (pages 10–18)', () => {
  it('keeps every questionId unique and <= 64 chars (Prisma VARCHAR(64))', () => {
    const ids = [
      ...fichePart2QuestionIdsForModule('articulation'),
      ...fichePart2QuestionIdsForModule('prosody'),
      ...fichePart2QuestionIdsForModule('intelligibility'),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.length).toBeGreaterThan(0);
      expect(id.length).toBeLessThanOrEqual(64);
    }
  });

  it('preserves exact consonant groups, vowels, and 29 syllable stimuli (including duplicate /ré/)', () => {
    expect(CONSONANT_GROUPS.map((c) => c.label)).toEqual([
      'س / ث / ص',
      'م / ن',
      'ذ / ز',
      'خ / غ',
      'ق / ك',
      'ش / س',
      'د / ت',
      'ر / ل',
      'ز / ظ',
      'ه / و',
    ]);
    expect(VOWEL_ITEMS.map((v) => v.label)).toEqual(['/a/', '/i/', '/u/']);
    expect(SYLLABLE_STIMULI_RAW).toEqual([
      '/ba/', '/bab/', '/du/', '/br/', '/ré/', '/wa/', '/bor/', '/ob/', '/koy/', '/Eli/',
      '/klo/', '/etc/', '/lé/', '/ré/', '/ray/', '/par/', '/pil/', '/moi/', '/fou/', '/raj/',
      '/hou/', '/kroo/', '/Erou/', '/bol/', '/Star/', '/grou/', '/Han/', '/Ské/', '/Skay/',
    ]);
    expect(SYLLABLE_STIMULI).toHaveLength(29);
    // Duplicate /ré/ at indices 4 and 13 MUST have independent questionIds.
    expect(SYLLABLE_STIMULI[4].label).toBe('/ré/');
    expect(SYLLABLE_STIMULI[13].label).toBe('/ré/');
    expect(SYLLABLE_STIMULI[4].questionId).not.toBe(SYLLABLE_STIMULI[13].questionId);
  });

  it('does NOT invent nonword stimuli while PDF pages 12–14 are missing', () => {
    expect(NONWORD_GROUPS).toHaveLength(3);
    expect(NONWORD_GROUPS.map((g) => g.syllableCount)).toEqual([2, 3, 4]);
    for (const g of NONWORD_GROUPS) {
      expect(g.sourcePending).toBe(true);
      expect(g.stimuli).toEqual([]);
    }
  });

  it('serializes and parses stimulus evaluations and nonword responses cleanly', () => {
    const rawStim = serializeStimulusEvaluation({
      status: 'absent',
      errorType: 'substitution',
      stability: 'variable',
    });
    expect(parseStimulusEvaluation(rawStim)).toEqual({
      status: 'absent',
      errorType: 'substitution',
      stability: 'variable',
    });
    expect(serializeStimulusEvaluation({})).toBe('');
    expect(parseStimulusEvaluation('not-json')).toEqual({});

    const rawNwCorrect = serializeNonwordResponse({
      patientResponse: 'bata',
      correct: 'yes',
      errorType: 'omission',
      errorPosition: 'final',
      stability: 'stable',
    });
    // Error details cleared when marked correct.
    expect(parseNonwordResponse(rawNwCorrect)).toEqual({
      patientResponse: 'bata',
      correct: 'yes',
      stability: 'stable',
    });

    const rawNwWrong = serializeNonwordResponse({
      patientResponse: 'bada',
      correct: 'no',
      errorType: 'substitution',
      errorPosition: 'medial',
      stability: 'variable',
    });
    expect(parseNonwordResponse(rawNwWrong)).toEqual({
      patientResponse: 'bada',
      correct: 'no',
      errorType: 'substitution',
      errorPosition: 'medial',
      stability: 'variable',
    });
  });

  it('matches exact prosody, DDK, automatic speech, spontaneous speech, and intelligibility counts', () => {
    expect(PROSODY_CRITERIA).toHaveLength(8);
    expect(DDK_AMR_SEQUENCES.map((s) => s.label)).toEqual([
      '[pa pa pa]',
      '[ta ta ta]',
      '[ka ka ka]',
      '[ra ra ra]',
    ]);
    expect(DDK_SMR_SEQUENCES.map((s) => s.label)).toEqual([
      '[pa ta ka]',
      '[Sti Sti Sti]',
      '[Stiu Stra Stau]',
    ]);
    expect(AUTOMATIC_SPEECH_EXERCISES).toHaveLength(3);
    expect(AUTOMATIC_SPEECH_CRITERIA).toHaveLength(6);
    expect(SPONTANEOUS_PICTURE_SLOTS).toEqual([1, 2, 3, 4]);
    expect(SPONTANEOUS_PICTURES).toHaveLength(4);
    expect(SPONTANEOUS_PICTURES[0].src).toBe('/images/spontaneous-speech/spontaneous-speech-1-sleeping-bed.jpg');
    expect(SPONTANEOUS_PICTURES[1].src).toBe('/images/spontaneous-speech/spontaneous-speech-2-burning-house.jpg');
    expect(SPONTANEOUS_PICTURES[2].src).toBe('/images/spontaneous-speech/spontaneous-speech-3-kitchen-scene.jpg');
    expect(SPONTANEOUS_PICTURES[3].src).toBeNull();
    // Every supplied image file exists in public/ and is unique
    const supplied = SPONTANEOUS_PICTURES.filter((p) => p.src !== null);
    expect(new Set(supplied.map((p) => p.src)).size).toBe(3);
    for (const pic of supplied) {
      const filePath = resolve(process.cwd(), 'public', pic.src!.replace(/^\//, ''));
      expect(existsSync(filePath), `missing image asset ${filePath}`).toBe(true);
    }
    expect(SPONTANEOUS_INDICATORS).toHaveLength(7);
    expect(INTELLIGIBILITY_QUESTIONS).toHaveLength(8);
    expect(PRESENCE_BINARY_OPTIONS.map((o) => o.code)).toEqual(['present', 'absent']);
    expect(PRESENCE_TRI_OPTIONS.map((o) => o.code)).toEqual(['present', 'absent', 'not_evaluated']);
    expect(YES_NO_NOT_EVAL_OPTIONS.map((o) => o.code)).toEqual(['yes', 'no', 'not_evaluated']);
  });

  it('maps not_evaluated cleanly to backend NOT_EVALUATED ResponseState', () => {
    expect(responseStateFor('present')).toBe('ANSWERED');
    expect(responseStateFor('absent')).toBe('ANSWERED');
    expect(responseStateFor('yes')).toBe('ANSWERED');
    expect(responseStateFor('no')).toBe('ANSWERED');
    expect(responseStateFor('not_evaluated')).toBe('NOT_EVALUATED');
    expect(responseStateFor('not_assessed')).toBe('NOT_EVALUATED');
    expect(responseStateFor('unknown')).toBe('UNKNOWN');
  });

  it('validates optional non-negative numeric speech measurements', () => {
    expect(validateNonNegativeDecimal('')).toEqual({ valid: true, normalized: '' });
    expect(validateNonNegativeDecimal('0')).toEqual({ valid: true, normalized: '0' });
    expect(validateNonNegativeDecimal('112.5')).toEqual({ valid: true, normalized: '112.5' });
    expect(validateNonNegativeDecimal('1,8')).toEqual({ valid: true, normalized: '1.8' });
    expect(validateNonNegativeDecimal('-5').valid).toBe(false);
    expect(validateNonNegativeDecimal('abc').valid).toBe(false);
  });

  it('detects saved entries per module for completion check', () => {
    const saved = {
      'asm-1:fiche:art:c:0': 'present',
      'asm-1:fiche:ddk:amr:0': 'absent',
      'asm-1:fiche:int:q1': 'yes',
    };
    expect(hasFichePart2EntriesForModule('articulation', 'asm-1', saved)).toBe(true);
    expect(hasFichePart2EntriesForModule('prosody', 'asm-1', saved)).toBe(true);
    expect(hasFichePart2EntriesForModule('intelligibility', 'asm-1', saved)).toBe(true);
    expect(hasFichePart2EntriesForModule('articulation', 'asm-2', saved)).toBe(false);
  });
});
