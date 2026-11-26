// The eight clinical assessment domains (Spec §4 / FR-09).
// Structural definitions only. Task instructions and protocols remain
// PENDING CLINICAL VALIDATION (CV-01, CV-02) and are intentionally not
// invented here.
export interface DomainDef {
  code: string;
  title: string;
}

export const DOMAIN_DEFS: DomainDef[] = [
  { code: 'oral-motor', title: 'Orofacial Motor' },
  { code: 'respiration', title: 'Respiration' },
  { code: 'phonation', title: 'Phonation / Voice' },
  { code: 'resonance', title: 'Resonance' },
  { code: 'articulation', title: 'Articulation' },
  { code: 'prosody', title: 'Prosody' },
  { code: 'intelligibility', title: 'Intelligibility' },
  { code: 'clinical-signs', title: 'General Clinical Observations' },
];

export const DOMAIN_CODES = DOMAIN_DEFS.map((d) => d.code);
