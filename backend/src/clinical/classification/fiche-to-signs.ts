import type { EngineFinding } from './classification-engine.js';

/**
 * Deterministic, clinically conservative derivation of candidate 65-sign
 * observations from saved 18-page Fiche (`QuestionnaireResponse`) answers.
 *
 * Rules:
 *  - Only unambiguous 1-to-1 clinical equivalents are mapped.
 *  - Explicit `ClinicalSign` rows entered by the clinician ALWAYS take
 *    precedence over derived Fiche observations.
 *  - Unanswered or `not_evaluated` Fiche items are NEVER treated as ABSENT.
 */
export function deriveSignsFromFicheResponses(
  responses: readonly { questionId: string; answerValue: string | null; responseState: string }[],
  signCategoryMap: ReadonlyMap<string, string>,
): EngineFinding[] {
  const byQid = new Map<string, string>();
  for (const r of responses) {
    if (r.responseState === 'ANSWERED' && r.answerValue && r.answerValue.trim() !== '') {
      byQid.set(r.questionId, r.answerValue);
    }
  }

  const derived = new Map<string, EngineFinding>();
  const add = (signId: string, status: EngineFinding['status'], note: string) => {
    const categorie = signCategoryMap.get(signId);
    if (!categorie) return;
    if (!derived.has(signId)) {
      derived.set(signId, {
        code: signId,
        domainCode: categorie,
        status,
        notes: note,
        source: 'FICHE_EVALUATION',
      });
    }
  };

  // Page 3 — Respiration
  if (byQid.get('fiche:resp:cp3') === 'yes') {
    add('RESP003', 'OBSERVED', 'Fiche p.3 — Bruit inspiratoire audible pendant la parole');
  } else if (byQid.get('fiche:resp:cp3') === 'no') {
    add('RESP003', 'ABSENT_AFTER_ASSESSMENT', 'Fiche p.3 — Pas de bruit inspiratoire audible');
  }

  // Pages 4–5 — Phonation (Quality, Intensity, Pitch)
  const parseArr = (qid: string): string[] => {
    const raw = byQid.get(qid);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };

  const quality = new Set(parseArr('fiche:phon:quality'));
  if (quality.has('breathy')) add('PHO001', 'OBSERVED', 'Fiche p.4 — Voix soufflée');
  if (quality.has('strained')) add('PHO003', 'OBSERVED', 'Fiche p.4 — Voix forcée');
  if (quality.has('hoarse')) add('PHO004', 'OBSERVED', 'Fiche p.4 — Voix rauque');
  if (quality.has('tremulous')) add('PHO012', 'OBSERVED', 'Fiche p.4 — Voix tremblée');
  if (quality.has('voice_breaks')) add('PHO013', 'OBSERVED', 'Fiche p.4 — Arrêts vocaux');

  const intensity = new Set(parseArr('fiche:phon:intensity'));
  if (intensity.has('mono_intensity')) add('PHO007', 'OBSERVED', 'Fiche p.4 — Mono-intensité');
  if (intensity.has('reduced')) add('PHO009', 'OBSERVED', 'Fiche p.4 — Intensité réduite');
  if (intensity.has('excessive_variations')) add('PHO010', 'OBSERVED', 'Fiche p.4 — Variations excessives d’intensité');

  const pitch = new Set(parseArr('fiche:phon:pitch'));
  if (pitch.has('monotony')) add('PHO006', 'OBSERVED', 'Fiche p.4 — Monotonie (hauteur)');
  if (pitch.has('pitch_breaks')) add('PHO011', 'OBSERVED', 'Fiche p.4 — Ruptures de hauteur');

  // Page 6 — Resonance
  const nasality = byQid.get('fiche:reso:nasality');
  if (nasality === 'hypernasality') {
    add('REZ001', 'OBSERVED', 'Fiche p.6 — Hypernasalité');
  } else if (nasality === 'hyponasality') {
    add('REZ002', 'OBSERVED', 'Fiche p.6 — Hyponasalité');
  } else if (nasality === 'normal') {
    add('REZ001', 'ABSENT_AFTER_ASSESSMENT', 'Fiche p.6 — Résonance normale');
    add('REZ002', 'ABSENT_AFTER_ASSESSMENT', 'Fiche p.6 — Résonance normale');
  }

  const emission = byQid.get('fiche:reso:emission');
  if (emission === 'present') {
    add('REZ003', 'OBSERVED', 'Fiche p.6 — Émission nasale présente');
  } else if (emission === 'absent') {
    add('REZ003', 'ABSENT_AFTER_ASSESSMENT', 'Fiche p.6 — Émission nasale absente');
  }

  // Page 15 — Prosody
  if (byQid.get('fiche:pro:0') === 'present') {
    add('PHO006', 'OBSERVED', 'Fiche p.15 — Monotonie présente');
  }
  if (byQid.get('fiche:pro:5') === 'present') {
    add('PRO006', 'OBSERVED', 'Fiche p.15 — Pauses anormales');
  }

  return Array.from(derived.values());
}
