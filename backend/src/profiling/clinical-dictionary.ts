/**
 * NABRA V2 — Unified clinical signs dictionary, dysarthria types, documented
 * correspondences and profiling rules (Cahier des charges V2.0).
 *
 * SINGLE SOURCE OF TRUTH for the V2 profiling module. The database migration
 * seeds are generated from this module and the tests assert it against the
 * client specification, so drift between code, database and tests is
 * impossible without a failing test.
 *
 * Grounding rules honored here:
 *  - Every sign identifier (RESP001…NEU026), French label, category and every
 *    documented sign→type correspondence below is transcribed VERBATIM from
 *    the client specification (Cahier des charges V2.0, Phase 4/6/8 content).
 *  - Arabic labels for the SEVEN TYPES are transcribed verbatim from the
 *    client table (D01…D07).
 *  - Arabic labels and clinical definitions for the 65 SIGNS are NOT in the
 *    supplied specification text: they stay `null` = "pending client source
 *    document" (never fabricated). The same applies to Nom_AR/Definition_* of
 *    signs, type descriptions, per-sign Type_Observation beyond the category
 *    grouping and any bibliographic details beyond the client's own
 *    attribution (ASHA source adapted from Duffy, 2020).
 *  - All seeded correspondences and rules carry
 *    Statut_Validation = PENDING_VALIDATION: they are implemented and visible
 *    but remain INACTIVE for clinical use until validated by the responsible
 *    orthophoniste (enforced by the profiling engine, which reads only
 *    VALIDATED rows).
 *  - No invented associations, no diagnostic thresholds, no scores.
 */

/** Validation lifecycle shared by dictionary, correspondences and rules. */
export type StatutValidation = 'PENDING_VALIDATION' | 'VALIDATED' | 'REJECTED';

/** The six dictionary categories (Cahier des charges V2.0 §4). */
export const CATEGORIES = ['RESP', 'PHO', 'REZ', 'ART', 'PRO', 'NEU'] as const;
export type Categorie = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Categorie, { fr: string; ar: string }> = {
  RESP: { fr: 'Respiration', ar: 'التنفس' },
  PHO: { fr: 'Phonation', ar: 'التصويت والصوت' },
  REZ: { fr: 'Résonance', ar: 'الرنين' },
  ART: { fr: 'Articulation', ar: 'النطق' },
  PRO: { fr: 'Prosodie', ar: 'التنغيم والإيقاع' },
  NEU: { fr: 'Signes physiques et neuromoteurs', ar: 'العلامات الجسدية والعصبية الحركية' },
};

/** Observation kind per category, derived from the client's own category
 *  naming ("Signes physiques et neuromoteurs" for NEU; the five speech
 *  subsystem categories are perceptual speech observations). */
export const CATEGORY_OBSERVATION_KIND: Record<Categorie, string> = {
  RESP: 'perceptuel',
  PHO: 'perceptuel',
  REZ: 'perceptuel',
  ART: 'perceptuel',
  PRO: 'perceptuel',
  NEU: 'physique_neuromoteur',
};

export interface SigneCliniqueDef {
  signId: string;
  categorie: Categorie;
  nomFr: string;
  /** Pending client source document — never fabricated. */
  nomAr: null;
  definitionFr: null;
  definitionAr: null;
  typeObservation: string;
  referenceId: null;
  statutValidation: StatutValidation;
  actif: boolean;
}

/** The 65 signs, in the client's order, grouped by category. */
export const SIGNES_CLINIQUES: SigneCliniqueDef[] = [
  // ---- RESP — Respiration (6) ----
  { signId: 'RESP001', categorie: 'RESP', nomFr: 'Phrases courtes', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'RESP002', categorie: 'RESP', nomFr: 'Parole sur l’inspiration', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'RESP003', categorie: 'RESP', nomFr: 'Inspiration audible', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'RESP004', categorie: 'RESP', nomFr: 'Stridor inspiratoire', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'RESP005', categorie: 'RESP', nomFr: 'Inspiration brusque et forcée', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'RESP006', categorie: 'RESP', nomFr: 'Expiration brusque et forcée', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  // ---- PHO — Phonation (16) ----
  { signId: 'PHO001', categorie: 'PHO', nomFr: 'Voix soufflée continue', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO002', categorie: 'PHO', nomFr: 'Voix soufflée intermittente', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO003', categorie: 'PHO', nomFr: 'Voix étranglée / forcée', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO004', categorie: 'PHO', nomFr: 'Voix rauque ou harsh', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO005', categorie: 'PHO', nomFr: 'Diplophonie', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO006', categorie: 'PHO', nomFr: 'Monopitch', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO007', categorie: 'PHO', nomFr: 'Monoloudness', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO008', categorie: 'PHO', nomFr: 'Loudness decay', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO009', categorie: 'PHO', nomFr: 'Réduction de l’intensité vocale', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO010', categorie: 'PHO', nomFr: 'Variations excessives de l’intensité vocale', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO011', categorie: 'PHO', nomFr: 'Ruptures de hauteur vocale', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO012', categorie: 'PHO', nomFr: 'Tremblement vocal', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO013', categorie: 'PHO', nomFr: 'Arrêts vocaux', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO014', categorie: 'PHO', nomFr: 'Prolongation vocalique myoclonique', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO015', categorie: 'PHO', nomFr: 'Segments aphoniques intermittents', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PHO016', categorie: 'PHO', nomFr: 'Bruits vocaux inappropriés', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  // ---- REZ — Résonance (4) ----
  { signId: 'REZ001', categorie: 'REZ', nomFr: 'Hypernasalité', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'REZ002', categorie: 'REZ', nomFr: 'Hyponasalité / dénasalité', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'REZ003', categorie: 'REZ', nomFr: 'Émission nasale audible', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'REZ004', categorie: 'REZ', nomFr: 'Hypernasalité intermittente', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  // ---- ART — Articulation (4) ----
  { signId: 'ART001', categorie: 'ART', nomFr: 'Imprécision articulatoire', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'ART002', categorie: 'ART', nomFr: 'Décompositions articulatoires irrégulières', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'ART003', categorie: 'ART', nomFr: 'Distorsion des voyelles', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'ART004', categorie: 'ART', nomFr: 'Télescopage / slurring des syllabes', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  // ---- PRO — Prosodie (9) ----
  { signId: 'PRO001', categorie: 'PRO', nomFr: 'Débit lent', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO002', categorie: 'PRO', nomFr: 'Débit rapide / accéléré', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO003', categorie: 'PRO', nomFr: 'Accentuation excessive ou égale', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO004', categorie: 'PRO', nomFr: 'Réduction de l’accentuation', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO005', categorie: 'PRO', nomFr: 'Intervalles prolongés', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO006', categorie: 'PRO', nomFr: 'Pauses inappropriées', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO007', categorie: 'PRO', nomFr: 'Palilalie', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO008', categorie: 'PRO', nomFr: 'Dégradation avec l’augmentation du débit', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'PRO009', categorie: 'PRO', nomFr: 'Dégradation avec l’utilisation et récupération au repos', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'perceptuel', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  // ---- NEU — Signes physiques et neuromoteurs (26) ----
  { signId: 'NEU001', categorie: 'NEU', nomFr: 'Faiblesse musculaire', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU002', categorie: 'NEU', nomFr: 'Flaccidité musculaire', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU003', categorie: 'NEU', nomFr: 'Atrophie musculaire', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU004', categorie: 'NEU', nomFr: 'Fasciculations', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU005', categorie: 'NEU', nomFr: 'Hypoactivité du réflexe nauséeux', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU006', categorie: 'NEU', nomFr: 'Myokymies faciales', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU007', categorie: 'NEU', nomFr: 'Fatigabilité musculaire', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU008', categorie: 'NEU', nomFr: 'Synkinésies', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU009', categorie: 'NEU', nomFr: 'Hypertonie', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU010', categorie: 'NEU', nomFr: 'Hyperactivité du réflexe nauséeux', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU011', categorie: 'NEU', nomFr: 'Réflexes oraux pathologiques', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU012', categorie: 'NEU', nomFr: 'Dysmétrie', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU013', categorie: 'NEU', nomFr: 'Tremblement de la tête', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU014', categorie: 'NEU', nomFr: 'Hypomimie faciale', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU015', categorie: 'NEU', nomFr: 'Tremblement de la mâchoire, des lèvres ou de la langue', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU016', categorie: 'NEU', nomFr: 'Réduction de l’amplitude des mouvements pendant AMR', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU017', categorie: 'NEU', nomFr: 'Tremblement de repos', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU018', categorie: 'NEU', nomFr: 'Rigidité', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU019', categorie: 'NEU', nomFr: 'Mouvements involontaires', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU020', categorie: 'NEU', nomFr: 'Déviation soutenue de la tête', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU021', categorie: 'NEU', nomFr: 'Tics moteurs multiples', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU022', categorie: 'NEU', nomFr: 'Myoclonies', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU023', categorie: 'NEU', nomFr: 'Tremblement oro-facial ou pharyngé', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU024', categorie: 'NEU', nomFr: 'Grimaces faciales pendant la parole', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU025', categorie: 'NEU', nomFr: 'Faiblesse unilatérale de la partie inférieure du visage', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
  { signId: 'NEU026', categorie: 'NEU', nomFr: 'Faiblesse unilatérale de la langue sans atrophie ni fasciculations', nomAr: null, definitionFr: null, definitionAr: null, typeObservation: 'physique_neuromoteur', referenceId: null, statutValidation: 'PENDING_VALIDATION', actif: true },
];

export interface TypeDysarthrieDef {
  typeId: string;
  nomFr: string;
  nomAr: string;
  /** Pending client source document — never fabricated. */
  descriptionFr: null;
  descriptionAr: null;
  /** D07 (Mixte) has NO independent sign correspondence: it is derived from
   *  combinations of distinct documented profiles. */
  deriveDeCombinaisons: boolean;
  actif: boolean;
}

/** The seven types, verbatim from the client table (ids, FR and AR names). */
export const TYPES_DYSARTHRIE: TypeDysarthrieDef[] = [
  { typeId: 'D01', nomFr: 'Dysarthrie flasque', nomAr: 'الديسارثريا الرخوة', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: false, actif: true },
  { typeId: 'D02', nomFr: 'Dysarthrie spastique', nomAr: 'الديسارثريا التشنجية', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: false, actif: true },
  { typeId: 'D03', nomFr: 'Dysarthrie ataxique', nomAr: 'الديسارثريا الترنحية', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: false, actif: true },
  { typeId: 'D04', nomFr: 'Dysarthrie hypokinétique', nomAr: 'الديسارثريا ناقصة الحركة', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: false, actif: true },
  { typeId: 'D05', nomFr: 'Dysarthrie hyperkinétique', nomAr: 'الديسارثريا مفرطة الحركة', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: false, actif: true },
  { typeId: 'D06', nomFr: 'Dysarthrie unilatérale du motoneurone supérieur', nomAr: 'ديسارثريا العصبون الحركي العلوي أحادية الجانب', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: false, actif: true },
  { typeId: 'D07', nomFr: 'Dysarthrie mixte', nomAr: 'الديسارثريا المختلطة', descriptionFr: null, descriptionAr: null, deriveDeCombinaisons: true, actif: true },
];

/** The client's scientific attribution (Phase 6 — scientific safety rule).
 *  No bibliographic detail beyond the client's own wording is invented. */
export const SOURCES_SCIENTIFIQUES = [
  {
    key: 'asha-duffy-2020',
    citation: 'Caractéristiques décrites dans la source ASHA adaptée de Duffy (2020) — attribution client (Cahier des charges V2.0).',
    url: null as string | null,
    annee: 2020,
  },
];

/** Documented sign→type correspondences (Phase 6), transcribed verbatim.
 *  All remain PENDING_VALIDATION (inactive for clinical use) until validated
 *  by the responsible orthophoniste. */
export interface CorrespondanceDef {
  signId: string;
  typeId: string;
  natureAssociation: 'documentee';
  /** Set by the responsible orthophoniste at activation time; the client
   *  specification provides no per-mapping justification text (never
   *  fabricated). */
  justification: string | null;
  referenceKey: string;
  statutValidation: StatutValidation;
  version: number;
}

const D01: readonly string[] = ['RESP001', 'RESP002', 'RESP003', 'RESP004', 'PHO001', 'PHO005', 'REZ001', 'REZ003', 'NEU001', 'NEU002', 'NEU003', 'NEU004', 'NEU005', 'NEU006', 'NEU007', 'NEU008', 'PRO009'];
const D02: readonly string[] = ['PRO001', 'PHO003', 'PHO004', 'PHO011', 'NEU009', 'NEU010', 'NEU011'];
const D03: readonly string[] = ['PRO003', 'ART002', 'ART003', 'ART004', 'PHO010', 'NEU012', 'NEU013'];
const D04: readonly string[] = ['PHO006', 'PHO007', 'PHO008', 'PHO009', 'PRO002', 'PRO004', 'PRO006', 'PRO007', 'NEU014', 'NEU015', 'NEU016', 'NEU017', 'NEU018'];
const D05: readonly string[] = ['PRO005', 'RESP005', 'RESP006', 'PHO002', 'PHO003', 'PHO012', 'PHO013', 'PHO014', 'PHO016', 'REZ004', 'ART003', 'PHO010', 'PRO008', 'NEU019', 'NEU020', 'NEU021', 'NEU022', 'NEU023', 'NEU024'];
const D06: readonly string[] = ['PRO001', 'ART001', 'ART002', 'PHO003', 'PHO009', 'NEU025', 'NEU026'];

const DOCUMENTED: Readonly<Record<string, readonly string[]>> = { D01, D02, D03, D04, D05, D06 };

export const CORRESPONDANCES_SIGNES_TYPES: CorrespondanceDef[] = Object.entries(DOCUMENTED).flatMap(
  ([typeId, signIds]) =>
    signIds.map((signId) => ({
      signId,
      typeId,
      natureAssociation: 'documentee' as const,
      justification: null,
      referenceKey: 'asha-duffy-2020',
      statutValidation: 'PENDING_VALIDATION' as const,
      version: 1,
    })),
);

/** Profiling rules (Phase 8). The client's per-type "examine the association
 *  between …" lists are the compatible-sign sets; the AMR/SMR guidance lines
 *  are preserved verbatim as clinical conditions. NO required-sign minimums
 *  and NO contradictory-sign sets exist in the source: those fields stay
 *  empty (never invented). The coherence constants used by the engine are
 *  documented engine constants (see profiling-engine.ts), not clinical
 *  thresholds, and the whole rule set is PENDING_VALIDATION. */
export interface RegleProfilageDef {
  typeId: string;
  signesRequis: string[];
  signesCompatibles: string[];
  signesContradictoires: string[];
  conditionsCliniques: { amrSmr: string | null; note: string };
  referenceKey: string;
  statutValidation: StatutValidation;
  versionRegle: number;
}

export const REGLES_PROFILAGE: RegleProfilageDef[] = [
  {
    typeId: 'D01',
    signesRequis: [],
    signesCompatibles: [...D01],
    signesContradictoires: [],
    conditionsCliniques: {
      amrSmr: 'Examiner également des résultats AMR imprécis pertinents.',
      note: 'Examiner l’association entre hypernasalité, voix soufflée continue, diplophonie, inspiration audible ou stridor, émission nasale, phrases courtes, parole sur l’inspiration, faiblesse, flaccidité, atrophie, fasciculations, hypoactivité du réflexe nauséeux, myokymies faciales, fatigabilité et récupération au repos, synkinésies.',
    },
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    versionRegle: 1,
  },
  {
    typeId: 'D02',
    signesRequis: [],
    signesCompatibles: [...D02],
    signesContradictoires: [],
    conditionsCliniques: {
      amrSmr: 'Examiner également des résultats AMR lents et réguliers.',
      note: 'Examiner : débit lent, voix étranglée ou rauque/harsh, ruptures de hauteur vocale, hypertonie, réflexes oraux pathologiques, hyperactivité du réflexe nauséeux.',
    },
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    versionRegle: 1,
  },
  {
    typeId: 'D03',
    signesRequis: [],
    signesCompatibles: [...D03],
    signesContradictoires: [],
    conditionsCliniques: {
      amrSmr: 'Examiner également des résultats AMR irréguliers.',
      note: 'Examiner : accentuation excessive ou égale, décompositions articulatoires irrégulières, distorsion des voyelles, variations excessives de l’intensité, télescopage/slurring des syllabes, dysmétrie de la mâchoire, du visage et de la langue, tremblement de la tête.',
    },
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    versionRegle: 1,
  },
  {
    typeId: 'D04',
    signesRequis: [],
    signesCompatibles: [...D04],
    signesContradictoires: [],
    conditionsCliniques: {
      amrSmr: 'Examiner également des résultats AMR rapides et imprécis.',
      note: 'Examiner : monopitch, monoloudness, loudness decay, réduction de l’accentuation et de l’intensité, débit normal ou tendance à l’accélération, silences inappropriés, répétition rapide des phonèmes, palilalie, hypomimie faciale, tremblement de la mâchoire/des lèvres/de la langue, réduction de l’amplitude pendant AMR, tremblement de repos, rigidité.',
    },
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    versionRegle: 1,
  },
  {
    typeId: 'D05',
    signesRequis: [],
    signesCompatibles: [...D05],
    signesContradictoires: [],
    conditionsCliniques: {
      amrSmr: 'Examiner également des résultats AMR lents et irréguliers.',
      note: 'Examiner : intervalles prolongés, inspiration ou expiration brusque et forcée, voix soufflée transitoire, voix étranglée ou rauque transitoire, arrêts vocaux, tremblement vocal, prolongation vocalique myoclonique, hypernasalité intermittente, dégradation avec l’augmentation du débit, bruits vocaux inappropriés, segments soufflés ou aphoniques intermittents, distorsion des voyelles, variations excessives de l’intensité, mouvements involontaires, déviation soutenue de la tête, tics moteurs, myoclonies, tremblements oro-faciaux et pharyngés, grimaces faciales pendant la parole.',
    },
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    versionRegle: 1,
  },
  {
    typeId: 'D06',
    signesRequis: [],
    signesCompatibles: [...D06],
    signesContradictoires: [],
    conditionsCliniques: {
      amrSmr: null,
      note: 'Examiner : débit lent, imprécision articulatoire, décompositions articulatoires irrégulières, voix étranglée, réduction de l’intensité vocale, faiblesse unilatérale de la partie inférieure du visage, faiblesse unilatérale de la langue sans atrophie ni fasciculations.',
    },
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    versionRegle: 1,
  },
  {
    typeId: 'D07',
    signesRequis: [],
    signesCompatibles: [],
    signesContradictoires: [],
    conditionsCliniques: {
      amrSmr: null,
      note: 'D07 (Mixte) : examiner la coexistence de caractéristiques cliniquement cohérentes issues de plusieurs profils distincts documentés (ex. Flasque + Spastique, Spastique + Ataxique, Flasque + Spastique + autre composante documentée). Configurations possibles, jamais des règles de diagnostic automatique. Ne jamais proposer un profil mixte sur la seule présence de signes isolés ou sans rapport. Aucune correspondance de signes indépendante pour D07.',
    },
    referenceKey: 'asha-duffy-2020',
    statutValidation: 'PENDING_VALIDATION',
    versionRegle: 1,
  },
];

export function signeBySignId(signId: string): SigneCliniqueDef | undefined {
  return SIGNES_CLINIQUES.find((s) => s.signId === signId);
}

export function typeByTypeId(typeId: string): TypeDysarthrieDef | undefined {
  return TYPES_DYSARTHRIE.find((t) => t.typeId === typeId);
}
