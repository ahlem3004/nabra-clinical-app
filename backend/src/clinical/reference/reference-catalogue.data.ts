/**
 * NABRA — Clinical reference catalogue DATA (Phase 2.2-A).
 *
 * PROVENANCE: transcribed VERBATIM from the historical V2 reference commit
 * `2aaa14c` (backend/src/profiling/clinical-dictionary.ts), which itself
 * transcribes the client specification (Cahier des charges V2.0,
 * Phase 4/6/8 content). Only the reference CONTENT (stable identifiers,
 * categories, French labels, the client's own Arabic type labels, and the
 * documented sign→type correspondence pairs) is imported here — the V2
 * implementation code is NOT reused.
 *
 * Clinical-safety rules preserved from the source:
 *  - Arabic names, clinical definitions, type descriptions and per-
 *    correspondence justifications are NOT in the validated source material:
 *    they stay `null` = "pending client source document" (never fabricated).
 *  - Every correspondence is a TECHNICAL PROPOSAL imported with
 *    `justification: null` and seeds as PENDING_CLINICAL_VALIDATION — it
 *    never becomes clinically active merely by existing in the database.
 *    Clinic-scoped validation/activation is a separate clinical act
 *    (ClinicalTypeCorrespondenceActivation, later phase).
 *  - D07 (Dysarthrie mixte) is derived-only: the source defines NO direct
 *    sign correspondence for it (derivesFromCombinations = true).
 *  - The single bibliographic attribution is the client's own
 *    ("ASHA adapted from Duffy, 2020"); no bibliographic detail is invented.
 *
 * Do not edit rows by hand: this file is generated from the reference
 * extraction; content changes must come from a clinically validated source
 * document and a new seed version.
 */

/** The six dictionary categories (Cahier des charges V2.0 §4). */
export type SignCategoryName = 'RESP' | 'PHO' | 'REZ' | 'ART' | 'PRO' | 'NEU';

/** Observation kind per category: the five speech subsystem categories are
 *  perceptual speech observations; NEU ("Signes physiques et neuromoteurs")
 *  is a physical/neuromotor observation. Derived from the client's own
 *  category naming, exactly as in the reference source. */
export type SignObservationTypeName = 'PERCEPTUEL' | 'PHYSIQUE_NEUROMOTEUR';

/** The client's own scientific attribution (Phase 6 — scientific safety
 *  rule). No bibliographic detail beyond the client's wording is invented. */
export interface ReferenceSourceRow {
  key: string;
  citation: string;
  url: string | null;
  annee: number;
}

export interface ReferenceSignDefinitionRow {
  code: string;
  category: SignCategoryName;
  nomFr: string;
  nomAr: string | null;
  definitionFr: string | null;
  definitionAr: string | null;
  observationType: SignObservationTypeName;
}

export interface ReferenceTypeDefinitionRow {
  code: string;
  nomFr: string;
  nomAr: string;
  descriptionFr: string | null;
  descriptionAr: string | null;
  derivesFromCombinations: boolean;
}

export interface ReferenceCorrespondenceRow {
  signCode: string;
  typeCode: string;
  nature: 'DOCUMENTEE';
  justification: string | null;
  referenceKey: string;
  version: number;
}

export const REFERENCE_SOURCE: ReferenceSourceRow = {
  key: 'asha-duffy-2020',
  citation:
    'Caractéristiques décrites dans la source ASHA adaptée de Duffy (2020) — attribution client (Cahier des charges V2.0).',
  url: null,
  annee: 2020,
};

/** 65 clinical sign definitions, verbatim FR labels; Arabic/definitions pending. */
export const SIGN_DEFINITIONS: ReferenceSignDefinitionRow[] = [
  {"code": "RESP001", "category": "RESP", "nomFr": "Phrases courtes", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "RESP002", "category": "RESP", "nomFr": "Parole sur l’inspiration", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "RESP003", "category": "RESP", "nomFr": "Inspiration audible", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "RESP004", "category": "RESP", "nomFr": "Stridor inspiratoire", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "RESP005", "category": "RESP", "nomFr": "Inspiration brusque et forcée", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "RESP006", "category": "RESP", "nomFr": "Expiration brusque et forcée", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO001", "category": "PHO", "nomFr": "Voix soufflée continue", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO002", "category": "PHO", "nomFr": "Voix soufflée intermittente", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO003", "category": "PHO", "nomFr": "Voix étranglée / forcée", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO004", "category": "PHO", "nomFr": "Voix rauque ou harsh", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO005", "category": "PHO", "nomFr": "Diplophonie", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO006", "category": "PHO", "nomFr": "Monopitch", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO007", "category": "PHO", "nomFr": "Monoloudness", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO008", "category": "PHO", "nomFr": "Loudness decay", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO009", "category": "PHO", "nomFr": "Réduction de l’intensité vocale", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO010", "category": "PHO", "nomFr": "Variations excessives de l’intensité vocale", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO011", "category": "PHO", "nomFr": "Ruptures de hauteur vocale", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO012", "category": "PHO", "nomFr": "Tremblement vocal", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO013", "category": "PHO", "nomFr": "Arrêts vocaux", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO014", "category": "PHO", "nomFr": "Prolongation vocalique myoclonique", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO015", "category": "PHO", "nomFr": "Segments aphoniques intermittents", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PHO016", "category": "PHO", "nomFr": "Bruits vocaux inappropriés", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "REZ001", "category": "REZ", "nomFr": "Hypernasalité", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "REZ002", "category": "REZ", "nomFr": "Hyponasalité / dénasalité", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "REZ003", "category": "REZ", "nomFr": "Émission nasale audible", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "REZ004", "category": "REZ", "nomFr": "Hypernasalité intermittente", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "ART001", "category": "ART", "nomFr": "Imprécision articulatoire", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "ART002", "category": "ART", "nomFr": "Décompositions articulatoires irrégulières", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "ART003", "category": "ART", "nomFr": "Distorsion des voyelles", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "ART004", "category": "ART", "nomFr": "Télescopage / slurring des syllabes", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO001", "category": "PRO", "nomFr": "Débit lent", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO002", "category": "PRO", "nomFr": "Débit rapide / accéléré", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO003", "category": "PRO", "nomFr": "Accentuation excessive ou égale", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO004", "category": "PRO", "nomFr": "Réduction de l’accentuation", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO005", "category": "PRO", "nomFr": "Intervalles prolongés", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO006", "category": "PRO", "nomFr": "Pauses inappropriées", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO007", "category": "PRO", "nomFr": "Palilalie", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO008", "category": "PRO", "nomFr": "Dégradation avec l’augmentation du débit", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "PRO009", "category": "PRO", "nomFr": "Dégradation avec l’utilisation et récupération au repos", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PERCEPTUEL"},
  {"code": "NEU001", "category": "NEU", "nomFr": "Faiblesse musculaire", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU002", "category": "NEU", "nomFr": "Flaccidité musculaire", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU003", "category": "NEU", "nomFr": "Atrophie musculaire", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU004", "category": "NEU", "nomFr": "Fasciculations", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU005", "category": "NEU", "nomFr": "Hypoactivité du réflexe nauséeux", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU006", "category": "NEU", "nomFr": "Myokymies faciales", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU007", "category": "NEU", "nomFr": "Fatigabilité musculaire", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU008", "category": "NEU", "nomFr": "Synkinésies", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU009", "category": "NEU", "nomFr": "Hypertonie", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU010", "category": "NEU", "nomFr": "Hyperactivité du réflexe nauséeux", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU011", "category": "NEU", "nomFr": "Réflexes oraux pathologiques", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU012", "category": "NEU", "nomFr": "Dysmétrie", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU013", "category": "NEU", "nomFr": "Tremblement de la tête", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU014", "category": "NEU", "nomFr": "Hypomimie faciale", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU015", "category": "NEU", "nomFr": "Tremblement de la mâchoire, des lèvres ou de la langue", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU016", "category": "NEU", "nomFr": "Réduction de l’amplitude des mouvements pendant AMR", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU017", "category": "NEU", "nomFr": "Tremblement de repos", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU018", "category": "NEU", "nomFr": "Rigidité", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU019", "category": "NEU", "nomFr": "Mouvements involontaires", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU020", "category": "NEU", "nomFr": "Déviation soutenue de la tête", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU021", "category": "NEU", "nomFr": "Tics moteurs multiples", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU022", "category": "NEU", "nomFr": "Myoclonies", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU023", "category": "NEU", "nomFr": "Tremblement oro-facial ou pharyngé", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU024", "category": "NEU", "nomFr": "Grimaces faciales pendant la parole", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU025", "category": "NEU", "nomFr": "Faiblesse unilatérale de la partie inférieure du visage", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
  {"code": "NEU026", "category": "NEU", "nomFr": "Faiblesse unilatérale de la langue sans atrophie ni fasciculations", "nomAr": null, "definitionFr": null, "definitionAr": null, "observationType": "PHYSIQUE_NEUROMOTEUR"},
];

/** 7 dysarthria type definitions D01–D07; Arabic type labels verbatim from the client table; descriptions pending. */
export const TYPE_DEFINITIONS: ReferenceTypeDefinitionRow[] = [
  {"code": "D01", "nomFr": "Dysarthrie flasque", "nomAr": "الديسارثريا الرخوة", "descriptionFr": null, "descriptionAr": null, "derivesFromCombinations": false},
  {"code": "D02", "nomFr": "Dysarthrie spastique", "nomAr": "الديسارثريا التشنجية", "descriptionFr": null, "descriptionAr": null, "derivesFromCombinations": false},
  {"code": "D03", "nomFr": "Dysarthrie ataxique", "nomAr": "الديسارثريا الترنحية", "descriptionFr": null, "descriptionAr": null, "derivesFromCombinations": false},
  {"code": "D04", "nomFr": "Dysarthrie hypokinétique", "nomAr": "الديسارثريا ناقصة الحركة", "descriptionFr": null, "descriptionAr": null, "derivesFromCombinations": false},
  {"code": "D05", "nomFr": "Dysarthrie hyperkinétique", "nomAr": "الديسارثريا مفرطة الحركة", "descriptionFr": null, "descriptionAr": null, "derivesFromCombinations": false},
  {"code": "D06", "nomFr": "Dysarthrie unilatérale du motoneurone supérieur", "nomAr": "ديسارثريا العصبون الحركي العلوي أحادية الجانب", "descriptionFr": null, "descriptionAr": null, "derivesFromCombinations": false},
  {"code": "D07", "nomFr": "Dysarthrie mixte", "nomAr": "الديسارثريا المختلطة", "descriptionFr": null, "descriptionAr": null, "derivesFromCombinations": true},
];

/** 70 proposed sign→type correspondences (Phase 6), transcribed verbatim; per-type source order preserved. */
export const SIGN_TYPE_CORRESPONDENCES: ReferenceCorrespondenceRow[] = [
  {"signCode": "RESP001", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "RESP002", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "RESP003", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "RESP004", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO001", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO005", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "REZ001", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "REZ003", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU001", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU002", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU003", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU004", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU005", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU006", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU007", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU008", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO009", "typeCode": "D01", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO001", "typeCode": "D02", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO003", "typeCode": "D02", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO004", "typeCode": "D02", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO011", "typeCode": "D02", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU009", "typeCode": "D02", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU010", "typeCode": "D02", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU011", "typeCode": "D02", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO003", "typeCode": "D03", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "ART002", "typeCode": "D03", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "ART003", "typeCode": "D03", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "ART004", "typeCode": "D03", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO010", "typeCode": "D03", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU012", "typeCode": "D03", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU013", "typeCode": "D03", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO006", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO007", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO008", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO009", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO002", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO004", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO006", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO007", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU014", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU015", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU016", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU017", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU018", "typeCode": "D04", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO005", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "RESP005", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "RESP006", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO002", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO003", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO012", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO013", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO014", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO016", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "REZ004", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "ART003", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO010", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO008", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU019", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU020", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU021", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU022", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU023", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU024", "typeCode": "D05", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PRO001", "typeCode": "D06", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "ART001", "typeCode": "D06", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "ART002", "typeCode": "D06", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO003", "typeCode": "D06", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "PHO009", "typeCode": "D06", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU025", "typeCode": "D06", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
  {"signCode": "NEU026", "typeCode": "D06", "nature": "DOCUMENTEE", "justification": null, "referenceKey": "asha-duffy-2020", "version": 1},
];
