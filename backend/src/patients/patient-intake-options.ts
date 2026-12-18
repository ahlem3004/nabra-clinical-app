/**
 * NABRA — Add-Patient intake option codes (sections 2–4 of the original
 * intake document, as provided verbatim by the owner).
 *
 * These codes are the STABLE persistence vocabulary shared by the API DTO
 * (validation) and the frontend form. Option LABELS (Arabic for the
 * consultation reasons, French for the medical conditions — exactly as
 * supplied by the owner) live in the frontend form and are never invented
 * here. The selection-mode per question (single ○ vs multiple □ in the
 * original PDF) could not be inspected (document not available in the
 * repository); multi-selection is used where clinically safe and is flagged
 * for confirmation against the original document.
 */

/** Section 2 — Motif de consultation (owner-provided wording). */
export const CONSULTATION_REASON_CODES = [
  'TROUBLE_PAROLE', // اضطراب الكلام
  'PAROLE_ININTELLIGIBLE', // كلام غير مفهوم
  'RETARDS_NOTOIRES', // تأخرات ملحوظة
  'LENTEUR_PAROLE', // بطء في الكلام
  'DIFFICULTES_ARTICULATION', // صعوبات في النطق
  'AUTRE', // Autre (+ free text in `consultReason`)
] as const;
export type ConsultationReasonCode = (typeof CONSULTATION_REASON_CODES)[number];

/** Section 3 — Antécédents médicaux (owner-provided wording). */
export const MEDICAL_CONDITION_CODES = [
  'AVC',
  'TRAUMATISME_CRANIEN',
  'MALADIE_NEURODEGENERATIVE',
  'PARKINSON',
  'ALZHEIMER',
  'SLA',
  'TUMEUR',
  'MALADIE_NEUROMUSCULAIRE',
  'AUTRES', // + free text in `medicalHistory`
] as const;
export type MedicalConditionCode = (typeof MEDICAL_CONDITION_CODES)[number];

/** Section 4 — Imagerie médicale: the modality, distinct from its report. */
export const IMAGING_MODALITY_CODES = ['SCANNER', 'IRM'] as const;
export type ImagingModalityCode = (typeof IMAGING_MODALITY_CODES)[number];

/** Defensive server-side filter: keeps only known codes, deduplicated. */
export function filterKnownCodes<T extends string>(allowed: readonly T[], values: unknown): T[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((v): v is T => typeof v === 'string' && (allowed as readonly string[]).includes(v)))];
}
