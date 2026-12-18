/**
 * NABRA — The ORIGINAL orthophonie evaluation fiche content (Phase 2.2-C).
 *
 * PROVENANCE: transcribed VERBATIM from the client specification (Cahier des
 * charges V2.0 / original 18-page handwritten form) as preserved in the
 * historical V2 reference commit `2aaa14c`
 * (backend/src/profiling/fiche-content.ts). This is a CONTENT-ONLY import
 * into the unified clinical module: the fiche integration (Phase 2.2-C) is a
 * new, assessment-scoped implementation — the V2 implementation code was not
 * reused. The clinical wording, order, options and pending-source markers
 * below are the verified clinical source; do not edit rows by hand.
 *
 * Clinical-safety rules preserved from the source:
 *  - Items that exist ONLY in PDF pages not part of the supplied
 *    specification text (page 10 consonant/vowel lists, page 11 syllables,
 *    pages 12–14 non-word groups, page 15 extra SMR sequences, stage-11
 *    images, AMR [ra-ra-ra] notation verification) are represented with
 *    control kinds 'pending-list' / 'pending-image' and are NEVER invented:
 *    the UI shows an explicit pending-source notice and the unresolved list
 *    is reported to the client.
 *  - 'Non évalué' is never interpreted as 'absent' (application-wide rule).
 *  - AMR/SMR items (stage 9) are EXAMINATION CONTEXT: they are fiche answers
 *    only — never profiling evidence, never auto-scored (approved rule; no
 *    clinical interpretation exists for them until an explicitly approved
 *    clinical rule states otherwise).
 */
/**
 * The ORIGINAL orthophonie evaluation fiche — the 12 stages in their original
 * order (Cahier des charges V2.0 / original 18-page handwritten form).
 *
 * CONTENT RULES HONORED:
 *  - Every stage, section, question, exercise, criterion and response option
 *    specified by the client is transcribed verbatim, in the original French
 *    and Arabic wording, in the original order.
 *  - Items that exist ONLY in the source PDF pages that are not part of the
 *    supplied specification text (page 10 consonant list, vowel list, page 11
 *    syllables, pages 12–14 non-word groups, page 15 extra SMR sequences,
 *    stage-11 images, AMR [ra-ra-ra] notation verification) are represented
 *    with control kind 'pending-list' / 'pending-image' and are NEVER
 *    invented. The UI displays an explicit pending-source notice for them and
 *    the unresolved-items list is reported to the client.
 *  - Observation criteria use Présent / Absent / Non évalué; question items
 *    use the fiche's own نعم / لا / لم يتم التقييم triple. "Non évalué" is
 *    never interpreted as "absent" (application-wide rule).
 */
export type FicheOption = { value: string; labelFr: string; labelAr?: string };

export type FicheControl =
  | { kind: 'single'; options: FicheOption[] }
  | { kind: 'multi'; options: FicheOption[] }
  | { kind: 'text'; multiline?: boolean }
  | { kind: 'number'; unit?: string }
  | { kind: 'recording'; instructionFr: string }
  | { kind: 'pending-list'; noteFr: string }
  | { kind: 'pending-image'; noteFr: string };

export interface FicheItem {
  id: string;
  labelFr: string;
  labelAr?: string;
  control: FicheControl;
  /** True when the item comes from a PDF-only page still missing. */
  pendingSource?: boolean;
}

export interface FicheSection {
  id: string;
  titleFr?: string;
  titleAr?: string;
  items: FicheItem[];
}

export interface FicheStage {
  stageNo: number;
  key: string;
  titleFr: string;
  titleAr: string;
  sections: FicheSection[];
}

const OBS: FicheOption[] = [
  { value: 'present', labelFr: 'Présent', labelAr: 'موجود' },
  { value: 'absent', labelFr: 'Absent', labelAr: 'غائب' },
  { value: 'non_evalue', labelFr: 'Non évalué', labelAr: 'لم يتم التقييم' },
];

const OUI_NON: FicheOption[] = [
  { value: 'oui', labelFr: 'نعم', labelAr: 'نعم' },
  { value: 'non', labelFr: 'لا', labelAr: 'لا' },
  { value: 'non_evalue', labelFr: 'لم يتم التقييم', labelAr: 'لم يتم التقييم' },
];

const obs = (id: string, labelFr: string, labelAr?: string): FicheItem => ({
  id,
  labelFr,
  labelAr,
  control: { kind: 'single', options: OBS },
});

export const FICHES_STAGES: FicheStage[] = [
  {
    stageNo: 1,
    key: 'informations-patient',
    titleFr: 'Informations du patient',
    titleAr: 'معلومات المريض',
    sections: [
      {
        id: 'personnelles',
        titleFr: 'A. Informations personnelles',
        items: [
          { id: 'nom', labelFr: 'Nom', control: { kind: 'text' } },
          { id: 'prenom', labelFr: 'Prénom', control: { kind: 'text' } },
          { id: 'date_naissance', labelFr: 'Date de naissance', control: { kind: 'text' } },
          { id: 'age', labelFr: 'Âge', control: { kind: 'number' } },
          { id: 'sexe', labelFr: 'Sexe', control: { kind: 'text' } },
          { id: 'date_evaluation', labelFr: 'Date de l’évaluation', control: { kind: 'text' } },
          { id: 'orthophoniste', labelFr: 'Orthophoniste', control: { kind: 'text' } },
        ],
      },
      {
        id: 'motif',
        titleFr: 'B. Motif de consultation',
        titleAr: 'سبب الاستشارة',
        items: [
          {
            id: 'motif_consultation',
            labelFr: 'Motif de consultation',
            control: {
              kind: 'multi',
              options: [
                { value: 'trouble_parole', labelFr: 'اضطراب الكلام', labelAr: 'اضطراب الكلام' },
                { value: 'parole_incomprehensible', labelFr: 'كلام غير مفهوم', labelAr: 'كلام غير مفهوم' },
                { value: 'modifications_vocales', labelFr: 'تغيرات صوتية', labelAr: 'تغيرات صوتية' },
                { value: 'lenteur_parole', labelFr: 'بطء في الكلام', labelAr: 'بطء في الكلام' },
                { value: 'difficultes_articulation', labelFr: 'صعوبات في النطق', labelAr: 'صعوبات في النطق' },
                { value: 'autre', labelFr: 'Autre', labelAr: 'أخرى' },
              ],
            },
          },
          { id: 'motif_autre_details', labelFr: 'Autre — précisez', control: { kind: 'text', multiline: true } },
        ],
      },
      {
        id: 'antecedents_medicaux',
        titleFr: 'C. Anamnèse — Antécédents médicaux',
        items: [
          {
            id: 'antecedents_medicaux',
            labelFr: 'Antécédents médicaux',
            control: {
              kind: 'multi',
              options: [
                { value: 'avc', labelFr: 'AVC' },
                { value: 'traumatisme_cranien', labelFr: 'Traumatisme crânien' },
                { value: 'maladie_neurodegenerative', labelFr: 'Maladie neurodégénérative' },
                { value: 'parkinson', labelFr: 'Parkinson' },
                { value: 'alzheimer', labelFr: 'Alzheimer' },
                { value: 'sla', labelFr: 'SLA / ALS' },
                { value: 'tumeur', labelFr: 'Tumeur' },
                { value: 'maladie_neuromusculaire', labelFr: 'Maladie neuromusculaire' },
                { value: 'autres', labelFr: 'Autres' },
              ],
            },
          },
          { id: 'antecedents_medicaux_details', labelFr: 'Précisions', control: { kind: 'text', multiline: true } },
        ],
      },
      {
        id: 'antecedents_neurologiques',
        titleFr: 'D. Antécédents neurologiques',
        titleAr: 'التاريخ العصبي',
        items: [
          { id: 'date_apparition_symptomes', labelFr: 'تاريخ ظهور الأعراض', labelAr: 'تاريخ ظهور الأعراض', control: { kind: 'text' } },
          { id: 'evaluation_medicale', labelFr: 'التقييم الطبي', labelAr: 'التقييم الطبي', control: { kind: 'text', multiline: true } },
          { id: 'examens_medicaux', labelFr: 'الفحوصات الطبية', labelAr: 'الفحوصات الطبية', control: { kind: 'text', multiline: true } },
          { id: 'imagerie_medicale', labelFr: 'التصوير الطبي', labelAr: 'التصوير الطبي', control: { kind: 'text', multiline: true } },
          { id: 'scanner_irm', labelFr: 'Scanner / IRM', control: { kind: 'text', multiline: true } },
          { id: 'cause_etiologie', labelFr: 'Cause / Étiologie', control: { kind: 'text', multiline: true } },
          { id: 'autres_informations', labelFr: 'Autres informations', control: { kind: 'text', multiline: true } },
        ],
      },
    ],
  },
  {
    stageNo: 2,
    key: 'respiration',
    titleFr: 'Évaluation de la respiration',
    titleAr: 'تقييم التنفس',
    sections: [
      {
        id: 'observation_repos',
        titleFr: 'A. Observation au repos',
        items: [
          obs('respiration_reguliere', 'Respiration régulière'),
          obs('respiration_irreguliere', 'Respiration irrégulière'),
          obs('respiration_superficielle', 'Respiration superficielle'),
          obs('respiration_buccale', 'Respiration buccale'),
          obs('respiration_nasale', 'Respiration nasale'),
          obs('mouvements_associes', 'Mouvements associés'),
        ],
      },
      {
        id: 'coordination_pneumo_phonique',
        titleFr: 'B. Coordination pneumo-phonique',
        items: [
          { id: 'q1_demarrage_nfs', labelFr: 'هل يبدأ الكلام بعد أخذ نفس مناسب؟', labelAr: 'هل يبدأ الكلام بعد أخذ نفس مناسب؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q1_demarrage_nfs_obs', labelFr: 'Observation / commentaire', control: { kind: 'text', multiline: true } },
          { id: 'q2_nifs_yanfadu', labelFr: 'هل ينفد النفس أثناء الكلام؟', labelAr: 'هل ينفد النفس أثناء الكلام؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q2_nifs_yanfadu_obs', labelFr: 'Observation / commentaire', control: { kind: 'text', multiline: true } },
          { id: 'q3_inspiration_audible', labelFr: 'هل توجد inspiration audible أثناء الكلام؟', labelAr: 'هل توجد inspiration audible أثناء الكلام؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q3_inspiration_audible_obs', labelFr: 'Observation / commentaire', control: { kind: 'text', multiline: true } },
          { id: 'q4_flux_air', labelFr: 'هل توجد صعوبة في المحافظة على تدفق هوائي مناسب؟', labelAr: 'هل توجد صعوبة في المحافظة على تدفق هوائي مناسب؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q4_flux_air_obs', labelFr: 'Observation / commentaire', control: { kind: 'text', multiline: true } },
        ],
      },
    ],
  },
  {
    stageNo: 3,
    key: 'phonation-voix',
    titleFr: 'Évaluation de la phonation / voix',
    titleAr: 'تقييم التصويت والصوت',
    sections: [
      {
        id: 'qualite_vocale',
        titleFr: 'A. Qualité vocale',
        items: [
          obs('voix_soufflee', 'Voix soufflée'),
          obs('voix_rauque', 'Voix rauque'),
          obs('voix_forcee', 'Voix forcée'),
          obs('voix_faible', 'Voix faible'),
          obs('voix_instable', 'Voix instable'),
          obs('voix_tremblee', 'Voix tremblée'),
          obs('occlusions_vocales', 'Occlusions vocales'),
          obs('attaque_vocale_difficile', 'Attaque vocale difficile'),
        ],
      },
      {
        id: 'intensite',
        titleFr: 'B. Intensité',
        items: [
          obs('intensite_reduite', 'Intensité réduite'),
          obs('intensite_excessive', 'Intensité excessive'),
          obs('variations_excessives', 'Variations excessives'),
          obs('mono_intensite', 'Mono-intensité'),
          obs('difficulte_augmenter', 'Difficulté à augmenter l’intensité'),
          obs('difficulte_diminuer', 'Difficulté à diminuer l’intensité'),
        ],
      },
      {
        id: 'hauteur',
        titleFr: 'C. Hauteur',
        items: [
          obs('hauteur_basse', 'Hauteur basse'),
          obs('hauteur_elevee', 'Hauteur élevée'),
          obs('monotonie', 'Monotonie'),
          obs('variations_reduites', 'Variations réduites'),
          obs('variations_excessives_h', 'Variations excessives'),
          obs('ruptures_hauteur', 'Ruptures de hauteur'),
        ],
      },
      {
        id: 'tache_vocale',
        titleFr: 'D. Tâche vocale',
        items: [
          { id: 'tache_vocale_instruction', labelFr: 'Faites le son /a/ de manière prolongée.', control: { kind: 'recording', instructionFr: 'Faites le son /a/ de manière prolongée.' } },
          { id: 'duree_phonatoire', labelFr: 'Durée phonatoire (secondes)', control: { kind: 'number', unit: 's' } },
        ],
      },
    ],
  },
  {
    stageNo: 4,
    key: 'resonance',
    titleFr: 'Évaluation de la résonance',
    titleAr: 'تقييم الرنين',
    sections: [
      {
        id: 'nasalite',
        titleFr: 'A. Nasalité',
        items: [
          {
            id: 'nasalite',
            labelFr: 'Nasalité',
            control: {
              kind: 'single',
              options: [
                { value: 'hypernasalite', labelFr: 'Hypernasalité' },
                { value: 'hyponasalite', labelFr: 'Hyponasalité' },
                { value: 'resonance_normale', labelFr: 'Résonance normale' },
                { value: 'resonance_palatale_nasale', labelFr: 'Résonance palatale et nasale' },
                { value: 'non_evaluee', labelFr: 'Non évaluée' },
              ],
            },
          },
        ],
      },
      {
        id: 'emission_nasale',
        titleFr: 'B. Émission nasale',
        items: [
          {
            id: 'emission_nasale',
            labelFr: 'Émission nasale',
            control: {
              kind: 'single',
              options: [
                { value: 'presente', labelFr: 'Présente' },
                { value: 'absente', labelFr: 'Absente' },
                { value: 'non_evaluee', labelFr: 'Non évaluée' },
              ],
            },
          },
        ],
      },
    ],
  },
  {
    stageNo: 5,
    key: 'motricite-blf',
    titleFr: 'Motricité bucco-linguo-faciale',
    titleAr: 'الحركة الفموية الوجهية',
    sections: [
      {
        id: 'bouche',
        titleFr: '1. Bouche',
        items: [
          obs('ouvrir_bouche', 'Ouvrir la bouche'),
          obs('deplacer_machoire', 'Déplacer la mâchoire de gauche à droite'),
        ],
      },
      {
        id: 'levres',
        titleFr: '2. Lèvres',
        items: [
          obs('montrer_dents', 'Montrer les dents'),
          obs('projeter_levres', 'Projeter les lèvres vers l’avant'),
        ],
      },
      {
        id: 'langue',
        titleFr: '3. Langue',
        items: [
          obs('tirer_langue', 'Tirer la langue'),
          obs('langue_vers_nez', 'Mettre la langue vers le nez'),
          obs('cliquer_langue', 'Claquer la langue'),
        ],
      },
      {
        id: 'joues',
        titleFr: '4. Joues',
        items: [
          obs('gonfler_joues', 'Gonfler les joues'),
          obs('aspirer_joues', 'Aspirer (faire sortir l’air)'),
          obs('souffler', 'Souffler'),
          {
            id: 'joues_symetrie',
            labelFr: 'Symétrie',
            control: {
              kind: 'single',
              options: [
                { value: 'symetrique', labelFr: 'Symétrique' },
                { value: 'asymetrique', labelFr: 'Asymétrique' },
                { value: 'non_evalue', labelFr: 'Non évalué' },
              ],
            },
          },
        ],
      },
      {
        id: 'haut_visage',
        titleFr: '5. Haut du visage',
        items: [
          obs('fermer_yeux', 'Fermer les yeux'),
          obs('froncer_sourcils', 'Froncer les sourcils'),
          obs('clin_oeil', 'Faire un clin d’œil'),
        ],
      },
      {
        id: 'criteres_mouvements',
        titleFr: 'Critères d’évaluation des mouvements individuels',
        items: [
          {
            id: 'criteres_mouvements_individuels',
            labelFr: 'Critères observés (mouvements individuels)',
            control: {
              kind: 'multi',
              options: [
                { value: 'realisation_correcte', labelFr: 'Réalisation correcte' },
                { value: 'mouvement_incorrect', labelFr: 'Mouvement incorrect' },
                { value: 'difficulte_initiation', labelFr: 'Difficulté d’initiation' },
                { value: 'lenteur', labelFr: 'Lenteur' },
                { value: 'hesitation', labelFr: 'Hésitation' },
              ],
            },
          },
          { id: 'observations_mouvements', labelFr: 'Observations', control: { kind: 'text', multiline: true } },
        ],
      },
      {
        id: 'sequences_motrices',
        titleFr: '6. Séquences motrices',
        items: [
          obs('seq1', '1. Tirer la langue + fermer les yeux'),
          obs('seq2', '2. Ouvrir la bouche + mettre la langue vers le nez'),
          obs('seq3', '3. Gonfler les joues + faire un clin d’œil'),
          obs('seq4', '4. Ouvrir la bouche + toucher le menton avec la langue'),
          obs('seq5', '5. Gonfler les joues + montrer les dents + claquer la langue'),
          obs('seq6', '6. Tirer la langue + fermer les yeux + froncer les sourcils'),
          {
            id: 'criteres_sequences',
            labelFr: 'Critères observés (séquences motrices)',
            control: {
              kind: 'multi',
              options: [
                { value: 'ordre_correct', labelFr: 'Ordre correct' },
                { value: 'inversion', labelFr: 'Inversion' },
                { value: 'omission', labelFr: 'Omission' },
                { value: 'perseveration', labelFr: 'Persévération' },
                { value: 'addition', labelFr: 'Addition' },
                { value: 'retard_initiation', labelFr: 'Retard d’initiation' },
                { value: 'hesitation', labelFr: 'Hésitation' },
                { value: 'rupture_sequence', labelFr: 'Rupture de séquence' },
                { value: 'difficulte_programmation', labelFr: 'Difficulté de programmation motrice' },
              ],
            },
          },
          { id: 'observations_sequences', labelFr: 'Observations', control: { kind: 'text', multiline: true } },
        ],
      },
    ],
  },
  {
    stageNo: 6,
    key: 'articulation',
    titleFr: 'Évaluation de l’articulation',
    titleAr: 'تقييم النطق',
    sections: [
      {
        id: 'consonnes',
        titleFr: '1. Prononciation des consonnes',
        items: [
          {
            id: 'consonnes_grille',
            labelFr: 'Consonnes (liste originale — page 10 du formulaire)',
            control: { kind: 'pending-list', noteFr: 'Liste originale des consonnes arabes (page 10) en attente du document source — aucun son inventé.' },
            pendingSource: true,
          },
          { id: 'consonnes_affectees', labelFr: 'Consonnes affectées', control: { kind: 'text', multiline: true } },
        ],
      },
      {
        id: 'voyelles',
        titleFr: '2. Prononciation des voyelles',
        items: [
          {
            id: 'voyelles_grille',
            labelFr: 'Voyelles (liste originale du formulaire)',
            control: { kind: 'pending-list', noteFr: 'Liste originale des voyelles en attente du document source — aucun son inventé.' },
            pendingSource: true,
          },
          { id: 'voyelles_affectees', labelFr: 'Voyelles affectées', control: { kind: 'text', multiline: true } },
        ],
      },
      {
        id: 'types_erreurs',
        titleFr: '3. Types d’erreurs articulatoires',
        items: [
          {
            id: 'types_erreurs_articulatoires',
            labelFr: 'Types d’erreurs',
            control: {
              kind: 'multi',
              options: [
                { value: 'omission', labelFr: 'Omission' },
                { value: 'substitution', labelFr: 'Substitution' },
                { value: 'distorsion', labelFr: 'Distorsion' },
              ],
            },
          },
        ],
      },
      {
        id: 'syllabes',
        titleFr: '4. Syllabes',
        items: [
          {
            id: 'syllabes_grille',
            labelFr: 'Syllabes (liste originale — page 11 du formulaire)',
            control: { kind: 'pending-list', noteFr: 'Liste originale des syllabes (page 11), orthographe et séquence préservées — en attente du document source.' },
            pendingSource: true,
          },
          {
            id: 'syllabes_erreurs',
            labelFr: 'Types d’erreurs (syllabes)',
            control: {
              kind: 'multi',
              options: [
                { value: 'omission', labelFr: 'Omission' },
                { value: 'substitution', labelFr: 'Substitution' },
                { value: 'distorsion', labelFr: 'Distorsion' },
              ],
            },
          },
          {
            id: 'syllabes_stabilite',
            labelFr: 'Stabilité',
            control: {
              kind: 'single',
              options: [
                { value: 'stable', labelFr: 'Stable' },
                { value: 'variable', labelFr: 'Variable' },
                { value: 'non_evalue', labelFr: 'Non évalué' },
              ],
            },
          },
        ],
      },
    ],
  },
  {
    stageNo: 7,
    key: 'non-mots',
    titleFr: 'Répétition de non-mots',
    titleAr: 'تكرار كلمات غير دالة',
    sections: [
      {
        id: 'groupe1',
        titleFr: 'Groupe 1 (page 12 du formulaire)',
        items: [
          { id: 'groupe1_liste', labelFr: 'Non-mots du groupe 1', control: { kind: 'pending-list', noteFr: 'Non-mots originaux du groupe 1 (page 12) en attente du document source — jamais inventés ni remplacés.' }, pendingSource: true },
        ],
      },
      {
        id: 'groupe2',
        titleFr: 'Groupe 2 (page 13 du formulaire)',
        items: [
          { id: 'groupe2_liste', labelFr: 'Non-mots du groupe 2', control: { kind: 'pending-list', noteFr: 'Non-mots originaux du groupe 2 (page 13) en attente du document source — jamais inventés ni remplacés.' }, pendingSource: true },
        ],
      },
      {
        id: 'groupe3',
        titleFr: 'Groupe 3 (page 14 du formulaire)',
        items: [
          { id: 'groupe3_liste', labelFr: 'Non-mots du groupe 3', control: { kind: 'pending-list', noteFr: 'Non-mots originaux du groupe 3 (page 14) en attente du document source — jamais inventés ni remplacés.' }, pendingSource: true },
        ],
      },
      {
        id: 'reponses',
        titleFr: 'Réponses du patient (par item, une fois les listes fournies)',
        items: [
          {
            id: 'reponse_correcte',
            labelFr: 'Réponse correcte / incorrecte',
            control: {
              kind: 'single',
              options: [
                { value: 'correcte', labelFr: 'Correcte' },
                { value: 'incorrecte', labelFr: 'Incorrecte' },
                { value: 'non_evalue', labelFr: 'Non évalué' },
              ],
            },
          },
          {
            id: 'type_erreur',
            labelFr: 'Type d’erreur (si incorrecte)',
            control: {
              kind: 'single',
              options: [
                { value: 'distorsion', labelFr: 'Distorsion' },
                { value: 'substitution', labelFr: 'Substitution' },
                { value: 'omission', labelFr: 'Omission' },
                { value: 'simplification', labelFr: 'Simplification' },
                { value: 'complexification_ajout', labelFr: 'Complexification / ajout' },
                { value: 'autre', labelFr: 'Autre' },
              ],
            },
          },
          {
            id: 'position_erreur',
            labelFr: 'Position de l’erreur',
            control: {
              kind: 'single',
              options: [
                { value: 'initiale', labelFr: 'Initiale' },
                { value: 'medianne', labelFr: 'Médiane' },
                { value: 'finale', labelFr: 'Finale' },
              ],
            },
          },
          {
            id: 'stabilite',
            labelFr: 'Stabilité',
            control: {
              kind: 'single',
              options: [
                { value: 'stable', labelFr: 'Stable' },
                { value: 'variable', labelFr: 'Variable' },
              ],
            },
          },
          { id: 'reponse_recording', labelFr: 'Enregistrement de la réponse du patient', control: { kind: 'recording', instructionFr: 'Enregistrer la répétition du non-mot par le patient.' } },
        ],
      },
    ],
  },
  {
    stageNo: 8,
    key: 'prosodie',
    titleFr: 'Évaluation de la prosodie',
    titleAr: 'تقييم التنغيم والإيقاع',
    sections: [
      {
        id: 'criteres',
        items: [
          obs('monotonie', '1. Monotonie'),
          obs('variation_hauteur', '2. Variation de hauteur'),
          obs('variation_intensite', '3. Variation d’intensité'),
          obs('accentuation', '4. Accentuation'),
          obs('rythme', '5. Rythme'),
          obs('pauses', '6. Pauses'),
          obs('debit', '7. Débit'),
          obs('segmentation_syllabique', '8. Segmentation syllabique'),
        ],
      },
    ],
  },
  {
    stageNo: 9,
    key: 'ddk',
    titleFr: 'Évaluation de la diadococinésie (DDK)',
    titleAr: 'تقييم الحركات التناوبية السريعة (DDK)',
    sections: [
      {
        id: 'amr',
        titleFr: 'A. Alternating Motion Rate — AMR',
        items: [
          obs('amr_pa', '[pa-pa-pa]'),
          obs('amr_ta', '[ta-ta-ta]'),
          obs('amr_ka', '[ka-ka-ka]'),
          { ...obs('amr_ra', '[ra-ra-ra]'), pendingSource: true },
          { id: 'amr_ra_verification', labelFr: 'Notation à vérifier contre la page originale du formulaire avant utilisation clinique.', control: { kind: 'pending-list', noteFr: 'La notation [ra-ra-ra] doit être vérifiée visuellement contre le PDF original (page 15) — en attente de confirmation client.' }, pendingSource: true },
        ],
      },
      {
        id: 'smr',
        titleFr: 'B. Sequential Motion Rate — SMR',
        items: [
          obs('smr_pa_ta_ka', '[pa-ta-ka]'),
          { id: 'smr_sequence2', labelFr: 'Séquence 2 (page 15 du formulaire)', control: { kind: 'pending-list', noteFr: 'Séquence SMR originale (page 15) en attente du document source — notation extraite visuellement, jamais remplacée.' }, pendingSource: true },
          { id: 'smr_sequence3', labelFr: 'Séquence 3 (page 15 du formulaire)', control: { kind: 'pending-list', noteFr: 'Séquence SMR originale (page 15) en attente du document source — notation extraite visuellement, jamais remplacée.' }, pendingSource: true },
        ],
      },
      {
        id: 'resultats_amr',
        titleFr: 'Résultats structurés — AMR',
        items: [
          {
            id: 'amr_vitesse',
            labelFr: 'AMR — Vitesse',
            control: { kind: 'single', options: [{ value: 'lente', labelFr: 'Lente' }, { value: 'normale', labelFr: 'Normale' }, { value: 'rapide', labelFr: 'Rapide' }] },
          },
          {
            id: 'amr_regularite',
            labelFr: 'AMR — Régularité',
            control: { kind: 'single', options: [{ value: 'reguliere', labelFr: 'Régulière' }, { value: 'irreguliere', labelFr: 'Irrégulière' }] },
          },
          {
            id: 'amr_precision',
            labelFr: 'AMR — Précision',
            control: { kind: 'single', options: [{ value: 'precise', labelFr: 'Précise' }, { value: 'imprecise', labelFr: 'Imprecise' }] },
          },
          {
            id: 'amr_amplitude',
            labelFr: 'AMR — Amplitude',
            control: { kind: 'single', options: [{ value: 'normale', labelFr: 'Normale' }, { value: 'reduite', labelFr: 'Réduite' }] },
          },
        ],
      },
      {
        id: 'resultats_smr',
        titleFr: 'Résultats structurés — SMR',
        items: [
          {
            id: 'smr_vitesse',
            labelFr: 'SMR — Vitesse',
            control: { kind: 'single', options: [{ value: 'lente', labelFr: 'Lente' }, { value: 'normale', labelFr: 'Normale' }, { value: 'rapide', labelFr: 'Rapide' }] },
          },
          {
            id: 'smr_regularite',
            labelFr: 'SMR — Régularité',
            control: { kind: 'single', options: [{ value: 'reguliere', labelFr: 'Régulière' }, { value: 'irreguliere', labelFr: 'Irrégulière' }] },
          },
          {
            id: 'smr_precision',
            labelFr: 'SMR — Précision',
            control: { kind: 'single', options: [{ value: 'precise', labelFr: 'Précise' }, { value: 'imprecise', labelFr: 'Imprecise' }] },
          },
          {
            id: 'smr_coordination',
            labelFr: 'SMR — Coordination',
            control: { kind: 'single', options: [{ value: 'adaptee', labelFr: 'Adaptée' }, { value: 'perturbee', labelFr: 'Perturbée' }] },
          },
        ],
      },
    ],
  },
  {
    stageNo: 10,
    key: 'series-automatiques',
    titleFr: 'Évaluation des séries automatiques',
    titleAr: 'تقييم السلاسل التلقائية',
    sections: [
      {
        id: 'comptage',
        titleFr: '1. Comptage — « Comptez jusqu’à 20 sans vous arrêter. »',
        items: [
          obs('comptage_demarrage_spontane', 'Démarrage spontané'),
          obs('comptage_besoin_amorce', 'Besoin d’amorce'),
          obs('comptage_arret', 'Arrêt'),
          obs('comptage_debit', 'Débit'),
          obs('comptage_erreurs_articulatoires', 'Erreurs articulatoires'),
          obs('comptage_prosodie', 'Prosodie'),
        ],
      },
      {
        id: 'jours',
        titleFr: '2. Jours de la semaine — « Quels sont les jours de la semaine ? »',
        items: [
          obs('jours_demarrage_spontane', 'Démarrage spontané'),
          obs('jours_besoin_amorce', 'Besoin d’amorce'),
          obs('jours_arret', 'Arrêt'),
          obs('jours_debit', 'Débit'),
          obs('jours_erreurs_articulatoires', 'Erreurs articulatoires'),
          obs('jours_prosodie', 'Prosodie'),
        ],
      },
      {
        id: 'mois',
        titleFr: '3. Mois de l’année — « Quels sont les mois de l’année ? »',
        items: [
          obs('mois_demarrage_spontane', 'Démarrage spontané'),
          obs('mois_besoin_amorce', 'Besoin d’amorce'),
          obs('mois_arret', 'Arrêt'),
          obs('mois_debit', 'Débit'),
          obs('mois_erreurs_articulatoires', 'Erreurs articulatoires'),
          obs('mois_prosodie', 'Prosodie'),
        ],
      },
    ],
  },
  {
    stageNo: 11,
    key: 'parole-spontanee',
    titleFr: 'Évaluation de la parole spontanée',
    titleAr: 'تقييم الكلام التلقائي',
    sections: [
      {
        id: 'images',
        titleFr: 'Images originales de l’évaluation',
        items: [
          { id: 'images_originales', labelFr: 'Images originales', control: { kind: 'pending-image', noteFr: 'Images originales de l’évaluation en attente auprès de la cliente — aucune image de substitution n’est utilisée.' }, pendingSource: true },
          { id: 'consigne', labelFr: 'Consigne : « Décrivez cette image avec le plus de détails possible. »', control: { kind: 'recording', instructionFr: 'Décrivez cette image avec le plus de détails possible.' } },
        ],
      },
      {
        id: 'criteres',
        titleFr: 'Critères',
        items: [
          obs('nombre_mots_minute', '1. Nombre de mots par minute'),
          obs('amorces', '2. Amorces'),
          obs('approches', '3. Approches'),
          obs('tatonnements', '4. Tâtonnements'),
          obs('autocorrections', '5. Autocorrections'),
          obs('distorsions_consonnes', '6. Distorsions de consonnes'),
          obs('complexifications', '7. Complexifications (ajouts de phonèmes)'),
          obs('syllabations', '8. Syllabations'),
          obs('temps_latence', '9. Temps de latence entre les mots'),
        ],
      },
      {
        id: 'observations',
        items: [
          { id: 'observations_orthophoniste', labelFr: 'Observations de l’orthophoniste', control: { kind: 'text', multiline: true } },
        ],
      },
    ],
  },
  {
    stageNo: 12,
    key: 'intelligibilite',
    titleFr: 'Évaluation de l’intelligibilité',
    titleAr: 'تقييم وضوح الكلام',
    sections: [
      {
        id: 'questions',
        items: [
          { id: 'q1_kalam_mafhoum', labelFr: '1. هل الكلام مفهوم؟', labelAr: 'هل الكلام مفهوم؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q2_iadat_kalam', labelFr: '2. هل يحتاج المستمع إلى إعادة الكلام؟', labelAr: 'هل يحتاج المستمع إلى إعادة الكلام؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q3_kalimat_munazila', labelFr: '3. هل يفهم الكلام في الكلمات المنعزلة؟', labelAr: 'هل يفهم الكلام في الكلمات المنعزلة؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q4_jumal', labelFr: '4. هل يفهم الكلام في الجمل؟', labelAr: 'هل يفهم الكلام في الجمل؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q5_kalam_mutatabi', labelFr: '5. هل يفهم الكلام المتتابع؟', labelAr: 'هل يفهم الكلام المتتابع؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q6_suraa_kalam', labelFr: '6. هل يتأثر وضوح الكلام بسرعة الكلام؟', labelAr: 'هل يتأثر وضوح الكلام بسرعة الكلام؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q7_ibara', labelFr: '7. هل يتأثر بفهم العبارة؟', labelAr: 'هل يتأثر بفهم العبارة؟', control: { kind: 'single', options: OUI_NON } },
          { id: 'q8_tawasul', labelFr: '8. هل يتأثر بفهم التواصل؟', labelAr: 'هل يتأثر بفهم التواصل؟', control: { kind: 'single', options: OUI_NON } },
        ],
      },
    ],
  },
];

/** Stage ids allowed per stage (for structural validation of saved responses). */
export function ficheStageByNo(stageNo: number): FicheStage | undefined {
  return FICHES_STAGES.find((s) => s.stageNo === stageNo);
}

export function ficheItemIds(stageNo: number): Set<string> {
  const stage = ficheStageByNo(stageNo);
  const ids = new Set<string>();
  if (!stage) return ids;
  for (const section of stage.sections) for (const item of section.items) ids.add(item.id);
  return ids;
}

/** Stage 12 uses exactly the fiche's نعم / لا / لم يتم التقييم triple. */
export const INTELLIGIBILITE_OPTIONS = ['oui', 'non', 'non_evalue'] as const;

/** Extracts the structured AMR/SMR parameters (stage 9) for the profiling
 *  engine context — stored independently from the clinical-signs dictionary. */
export function extractAmrSmr(responses: Record<string, unknown>): {
  amr: { vitesse?: string; regularite?: string; precision?: string; amplitude?: string } | null;
  smr: { vitesse?: string; regularite?: string; precision?: string; coordination?: string } | null;
} {
  const pick = (id: string): string | undefined => {
    const v = responses[id];
    return typeof v === 'string' && v !== 'non_evalue' ? v : undefined;
  };
  const amr = {
    vitesse: pick('amr_vitesse'),
    regularite: pick('amr_regularite'),
    precision: pick('amr_precision'),
    amplitude: pick('amr_amplitude'),
  };
  const smr = {
    vitesse: pick('smr_vitesse'),
    regularite: pick('smr_regularite'),
    precision: pick('smr_precision'),
    coordination: pick('smr_coordination'),
  };
  const hasAmr = Object.values(amr).some((v) => v !== undefined);
  const hasSmr = Object.values(smr).some((v) => v !== undefined);
  return { amr: hasAmr ? amr : null, smr: hasSmr ? smr : null };
}
