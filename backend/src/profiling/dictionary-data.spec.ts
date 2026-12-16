import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  CORRESPONDANCES_SIGNES_TYPES,
  REGLES_PROFILAGE,
  SIGNES_CLINIQUES,
  SOURCES_SCIENTIFIQUES,
  TYPES_DYSARTHRIE,
} from './clinical-dictionary.js';

/**
 * Dictionary integrity vs the CLIENT SPECIFICATION (Cahier des charges V2.0):
 * exactly 65 original identifiers across 6 categories, no duplicates, exact
 * French labels, the seven types with their original Arabic names, the exact
 * documented correspondences (70 pairs, D07 has none) — everything pending
 * clinical validation and nothing invented.
 */

// Transcribed verbatim from the client specification.
const EXPECTED_COUNTS: Record<string, number> = { RESP: 6, PHO: 16, REZ: 4, ART: 4, PRO: 9, NEU: 26 };

const EXPECTED_TYPES: [string, string, string][] = [
  ['D01', 'Dysarthrie flasque', 'الديسارثريا الرخوة'],
  ['D02', 'Dysarthrie spastique', 'الديسارثريا التشنجية'],
  ['D03', 'Dysarthrie ataxique', 'الديسارثريا الترنحية'],
  ['D04', 'Dysarthrie hypokinétique', 'الديسارثريا ناقصة الحركة'],
  ['D05', 'Dysarthrie hyperkinétique', 'الديسارثريا مفرطة الحركة'],
  ['D06', 'Dysarthrie unilatérale du motoneurone supérieur', 'ديسارثريا العصبون الحركي العلوي أحادية الجانب'],
  ['D07', 'Dysarthrie mixte', 'الديسارثريا المختلطة'],
];

const EXPECTED_CORRESPONDENCES: Record<string, string[]> = {
  D01: ['RESP001', 'RESP002', 'RESP003', 'RESP004', 'PHO001', 'PHO005', 'REZ001', 'REZ003', 'NEU001', 'NEU002', 'NEU003', 'NEU004', 'NEU005', 'NEU006', 'NEU007', 'NEU008', 'PRO009'],
  D02: ['PRO001', 'PHO003', 'PHO004', 'PHO011', 'NEU009', 'NEU010', 'NEU011'],
  D03: ['PRO003', 'ART002', 'ART003', 'ART004', 'PHO010', 'NEU012', 'NEU013'],
  D04: ['PHO006', 'PHO007', 'PHO008', 'PHO009', 'PRO002', 'PRO004', 'PRO006', 'PRO007', 'NEU014', 'NEU015', 'NEU016', 'NEU017', 'NEU018'],
  D05: ['PRO005', 'RESP005', 'RESP006', 'PHO002', 'PHO003', 'PHO012', 'PHO013', 'PHO014', 'PHO016', 'REZ004', 'ART003', 'PHO010', 'PRO008', 'NEU019', 'NEU020', 'NEU021', 'NEU022', 'NEU023', 'NEU024'],
  D06: ['PRO001', 'ART001', 'ART002', 'PHO003', 'PHO009', 'NEU025', 'NEU026'],
};

const EXPECTED_FR_LABELS: [string, string][] = [
  ['RESP001', 'Phrases courtes'],
  ['RESP002', 'Parole sur l’inspiration'],
  ['RESP003', 'Inspiration audible'],
  ['RESP004', 'Stridor inspiratoire'],
  ['RESP005', 'Inspiration brusque et forcée'],
  ['RESP006', 'Expiration brusque et forcée'],
  ['PHO001', 'Voix soufflée continue'],
  ['PHO002', 'Voix soufflée intermittente'],
  ['PHO003', 'Voix étranglée / forcée'],
  ['PHO004', 'Voix rauque ou harsh'],
  ['PHO005', 'Diplophonie'],
  ['PHO006', 'Monopitch'],
  ['PHO007', 'Monoloudness'],
  ['PHO008', 'Loudness decay'],
  ['PHO009', 'Réduction de l’intensité vocale'],
  ['PHO010', 'Variations excessives de l’intensité vocale'],
  ['PHO011', 'Ruptures de hauteur vocale'],
  ['PHO012', 'Tremblement vocal'],
  ['PHO013', 'Arrêts vocaux'],
  ['PHO014', 'Prolongation vocalique myoclonique'],
  ['PHO015', 'Segments aphoniques intermittents'],
  ['PHO016', 'Bruits vocaux inappropriés'],
  ['REZ001', 'Hypernasalité'],
  ['REZ002', 'Hyponasalité / dénasalité'],
  ['REZ003', 'Émission nasale audible'],
  ['REZ004', 'Hypernasalité intermittente'],
  ['ART001', 'Imprécision articulatoire'],
  ['ART002', 'Décompositions articulatoires irrégulières'],
  ['ART003', 'Distorsion des voyelles'],
  ['ART004', 'Télescopage / slurring des syllabes'],
  ['PRO001', 'Débit lent'],
  ['PRO002', 'Débit rapide / accéléré'],
  ['PRO003', 'Accentuation excessive ou égale'],
  ['PRO004', 'Réduction de l’accentuation'],
  ['PRO005', 'Intervalles prolongés'],
  ['PRO006', 'Pauses inappropriées'],
  ['PRO007', 'Palilalie'],
  ['PRO008', 'Dégradation avec l’augmentation du débit'],
  ['PRO009', 'Dégradation avec l’utilisation et récupération au repos'],
  ['NEU001', 'Faiblesse musculaire'],
  ['NEU002', 'Flaccidité musculaire'],
  ['NEU003', 'Atrophie musculaire'],
  ['NEU004', 'Fasciculations'],
  ['NEU005', 'Hypoactivité du réflexe nauséeux'],
  ['NEU006', 'Myokymies faciales'],
  ['NEU007', 'Fatigabilité musculaire'],
  ['NEU008', 'Synkinésies'],
  ['NEU009', 'Hypertonie'],
  ['NEU010', 'Hyperactivité du réflexe nauséeux'],
  ['NEU011', 'Réflexes oraux pathologiques'],
  ['NEU012', 'Dysmétrie'],
  ['NEU013', 'Tremblement de la tête'],
  ['NEU014', 'Hypomimie faciale'],
  ['NEU015', 'Tremblement de la mâchoire, des lèvres ou de la langue'],
  ['NEU016', 'Réduction de l’amplitude des mouvements pendant AMR'],
  ['NEU017', 'Tremblement de repos'],
  ['NEU018', 'Rigidité'],
  ['NEU019', 'Mouvements involontaires'],
  ['NEU020', 'Déviation soutenue de la tête'],
  ['NEU021', 'Tics moteurs multiples'],
  ['NEU022', 'Myoclonies'],
  ['NEU023', 'Tremblement oro-facial ou pharyngé'],
  ['NEU024', 'Grimaces faciales pendant la parole'],
  ['NEU025', 'Faiblesse unilatérale de la partie inférieure du visage'],
  ['NEU026', 'Faiblesse unilatérale de la langue sans atrophie ni fasciculations'],
];

describe('V2 clinical dictionary vs the client specification', () => {
  it('contains exactly 65 signs with unique identifiers across 6 categories', () => {
    expect(SIGNES_CLINIQUES).toHaveLength(65);
    const ids = SIGNES_CLINIQUES.map((s) => s.signId);
    expect(new Set(ids).size).toBe(65);
    expect(new Set(CATEGORIES)).toEqual(new Set(['RESP', 'PHO', 'REZ', 'ART', 'PRO', 'NEU']));
    for (const [cat, count] of Object.entries(EXPECTED_COUNTS)) {
      expect(SIGNES_CLINIQUES.filter((s) => s.categorie === cat)).toHaveLength(count);
    }
  });

  it('carries the exact original French labels for all 65 signs', () => {
    expect(EXPECTED_FR_LABELS).toHaveLength(65);
    for (const [signId, nomFr] of EXPECTED_FR_LABELS) {
      const sign = SIGNES_CLINIQUES.find((s) => s.signId === signId);
      expect(sign, signId).toBeDefined();
      expect(sign!.nomFr).toBe(nomFr);
    }
  });

  it('keeps Arabic labels and definitions PENDING (never fabricated)', () => {
    for (const s of SIGNES_CLINIQUES) {
      expect(s.nomAr).toBeNull();
      expect(s.definitionFr).toBeNull();
      expect(s.definitionAr).toBeNull();
      expect(s.referenceId).toBeNull();
      expect(s.statutValidation).toBe('PENDING_VALIDATION');
      expect(s.actif).toBe(true);
    }
    // NEU signs are physical/neuromotor per the client's own category naming.
    for (const s of SIGNES_CLINIQUES.filter((x) => x.categorie === 'NEU')) {
      expect(s.typeObservation).toBe('physique_neuromoteur');
    }
  });

  it('contains exactly the seven dysarthria types with original FR and AR names', () => {
    expect(TYPES_DYSARTHRIE).toHaveLength(7);
    TYPES_DYSARTHRIE.forEach((t, i) => {
      expect(t.typeId).toBe(EXPECTED_TYPES[i][0]);
      expect(t.nomFr).toBe(EXPECTED_TYPES[i][1]);
      expect(t.nomAr).toBe(EXPECTED_TYPES[i][2]);
      expect(t.descriptionFr).toBeNull();
      expect(t.descriptionAr).toBeNull();
    });
    expect(TYPES_DYSARTHRIE.find((t) => t.typeId === 'D07')!.deriveDeCombinaisons).toBe(true);
    expect(TYPES_DYSARTHRIE.filter((t) => t.deriveDeCombinaisons)).toHaveLength(1);
  });

  it('implements exactly the documented correspondences (70 pairs; D07 none)', () => {
    expect(CORRESPONDANCES_SIGNES_TYPES).toHaveLength(70);
    for (const [typeId, expected] of Object.entries(EXPECTED_CORRESPONDENCES)) {
      const actual = CORRESPONDANCES_SIGNES_TYPES.filter((c) => c.typeId === typeId).map((c) => c.signId).sort();
      expect(actual, typeId).toEqual([...expected].sort());
    }
    expect(CORRESPONDANCES_SIGNES_TYPES.filter((c) => c.typeId === 'D07')).toHaveLength(0);
    // Every referenced sign exists in the dictionary (no dangling ids).
    for (const c of CORRESPONDANCES_SIGNES_TYPES) {
      expect(SIGNES_CLINIQUES.some((s) => s.signId === c.signId), c.signId).toBe(true);
    }
    for (const c of CORRESPONDANCES_SIGNES_TYPES) {
      expect(c.statutValidation).toBe('PENDING_VALIDATION');
      expect(c.natureAssociation).toBe('documentee');
      expect(c.referenceKey).toBe('asha-duffy-2020');
      expect(c.version).toBe(1);
    }
  });

  it('keeps the profiling rules faithful to the documented characteristics (no invented thresholds)', () => {
    expect(REGLES_PROFILAGE).toHaveLength(7);
    for (const r of REGLES_PROFILAGE) {
      expect(r.signesRequis).toEqual([]); // the source defines no required minimums
      expect(r.signesContradictoires).toEqual([]); // the source defines no contradictions
      expect(r.statutValidation).toBe('PENDING_VALIDATION');
      expect(r.versionRegle).toBe(1);
      if (r.typeId === 'D07') {
        expect(r.signesCompatibles).toEqual([]); // D07 has NO independent mapping
      } else {
        expect([...r.signesCompatibles].sort()).toEqual([...EXPECTED_CORRESPONDENCES[r.typeId]].sort());
      }
    }
    const amr = Object.fromEntries(REGLES_PROFILAGE.map((r) => [r.typeId, r.conditionsCliniques.amrSmr]));
    expect(amr.D01).toContain('AMR imprécis');
    expect(amr.D02).toContain('lents et réguliers');
    expect(amr.D03).toContain('irréguliers');
    expect(amr.D04).toContain('rapides et imprécis');
    expect(amr.D05).toContain('lents et irréguliers');
    expect(amr.D06).toBeNull();
    expect(amr.D07).toBeNull();
  });

  it('preserves the client scientific attribution without inventing bibliographic details', () => {
    expect(SOURCES_SCIENTIFIQUES).toHaveLength(1);
    expect(SOURCES_SCIENTIFIQUES[0].key).toBe('asha-duffy-2020');
    expect(SOURCES_SCIENTIFIQUES[0].citation).toContain('ASHA');
    expect(SOURCES_SCIENTIFIQUES[0].citation).toContain('Duffy (2020)');
    expect(SOURCES_SCIENTIFIQUES[0].url).toBeNull();
  });
});
